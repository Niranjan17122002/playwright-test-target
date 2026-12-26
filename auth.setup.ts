// Written by the test app, not by the AI: logs in ONCE before the tests
// and saves the session, so every test starts signed in. Never fails the
// run -- without a session, tests start signed out, as before.
import { chromium, type Browser, type FullConfig, type Request } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';

const STATE = path.join(__dirname, '.auth', 'state.json');
const RESULT = path.join(__dirname, 'login-check', 'result.json');
const USER_FIELD = "input[type=\"email\"]:not([type=\"password\"]), input[name=\"email\"]:not([type=\"password\"]), input[name=\"username\"]:not([type=\"password\"]), input[name=\"_username\"]:not([type=\"password\"]), input[id=\"username\"]:not([type=\"password\"]), input[autocomplete=\"username\"]:not([type=\"password\"]), input[autocomplete=\"email\"]:not([type=\"password\"]), input[placeholder*=\"email\" i]:not([type=\"password\"]), input[placeholder*=\"username\" i]:not([type=\"password\"]), input[name*=\"login\" i]:not([type=\"password\"]), input[name*=\"user\" i]:not([type=\"password\"])";
const BOXES_BEFORE = "xpath=preceding::input[not(@type) or @type='' or @type='text' or @type='email' or @type='tel' or @type='number']";
const PASSWORD_FIELD = 'input[type="password"]';
const SUBMIT = 'button[type="submit"], input[type="submit"], button:has-text("Sign in"), button:has-text("Log in"), button:has-text("Login")';
// A sign-in through another company (Google, GitHub, a passkey...) is never the saved login's button:
// seen live, "Sign in with Google" came before the real Login button and was pressed instead.
const OTHER_SIGN_IN = /\bwith\b|google|github|microsoft|apple|facebook|linkedin|\bsso\b|passkey/i;
const LOGIN_LINK = ["a:has-text(\"Log in\")", "a:has-text(\"Login\")", "a:has-text(\"Sign in\")", "a[href*=\"login\" i]", "button:has-text(\"Log in\")", "button:has-text(\"Login\")", "button:has-text(\"Sign in\")"].join(', ');
// The part of an address that says where to come back to after signing in.
const RETURN_NAME = /redirect|return|callback|continue|next|^back|goto|^dest|^target|^service$|reply|realm|relay|from_?ur[il]/i;
const MESSAGES = '[role="alert"], .alert, .error, .errors, .invalid-feedback, .text-danger, [class*="error" i], [class*="alert" i]';

function write(result: Record<string, unknown>) {
  fs.mkdirSync(path.dirname(RESULT), { recursive: true });
  fs.writeFileSync(RESULT, JSON.stringify(result));
}

// The website an address belongs to: company.com for login.company.com, but shop1.github.io as it is. The
// browser knows the endings that many owners share: it keeps a cookie for one of them without the leading
// dot. Asked in a window of its own; nothing is sent anywhere.
async function websiteOf(browser: Browser, address: string): Promise<string> {
  let host = '';
  try {
    const url = new URL(address);
    if (/^https?:$/.test(url.protocol)) host = url.hostname;
  } catch { /* not an address */ }
  if (!host) return '';
  if (['localhost', '127.0.0.1', '[::1]'].includes(host)) return 'localhost';
  const labels = host.split('.');
  const window = await browser.newContext();
  try {
    await window.addCookies(labels.map((_, at) => ({ name: 'x', value: 'x', domain: '.' + labels.slice(at).join('.'), path: '/' })));
    const shared = (await window.cookies()).filter((c) => !c.domain.startsWith('.')).map((c) => c.domain.split('.').length);
    return labels.slice(-Math.max(0, ...shared) - 1).join('.');
  } catch {
    return host; // an IP address is a website of its own
  } finally {
    await window.close();
  }
}

// The sign-in request an app gives its SAML service: it names the app's own address.
function samlText(value: string): string {
  const data = Buffer.from(value.replace(/ /g, '+'), 'base64');
  try { return zlib.inflateRawSync(data, { maxOutputLength: 100000 }).toString(); } catch { return data.toString(); }
}

// The addresses this one promises to come back to; one can be packed inside another.
function returnAddresses(address: string, depth = 0): string[] {
  const found: string[] = [];
  const query = address.slice(0, 20000).replace(/^[^?#]*/, '').replace(/[?#]/g, '&');
  new URLSearchParams(query).forEach((value, name) => {
    if (name.toLowerCase() === 'samlrequest') found.push(...(samlText(value).match(/https?:\/\/[^\s"'<>]+/g) || []));
    else if (RETURN_NAME.test(name)) found.push(value, ...(depth < 2 ? returnAddresses(value, depth + 1) : []));
  });
  return found;
}

export default async function globalSetup(config: FullConfig) {
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify({ cookies: [], origins: [] }));
  const user = process.env.APP_USERNAME;
  const password = process.env.APP_PASSWORD;
  const base = process.env.PLAYWRIGHT_BASE_URL;
  if (!user || !password || !base) { write({ ok: false, reason: 'no_login' }); return; }
  const use = (config.projects[0]?.use || {}) as { channel?: string; headless?: boolean };
  const proxy = process.env.TEST_PROXY ? { server: process.env.TEST_PROXY } : undefined;
  // On GitHub the tests run in a browser window: a site's bot check that lets them in can turn a browser without one away.
  const browser = await chromium.launch({ channel: use.channel, headless: !(process.env.CI && use.headless === false), proxy });
  try {
    let origin: string | undefined;
    try { origin = new URL(base).origin; } catch { origin = undefined; }
    const page = await (await browser.newContext({
      viewport: { width: 1280, height: 720 },
      // The browser's own sign-in box (HTTP Basic Auth), when the site has one.
      httpCredentials: origin ? { username: user, password, origin } : undefined,
    })).newPage();
    // A wrong login comes back as a 401 page; no login at all as a browser error.
    const boxRefused = { ok: false, reason: 'refused', message: "The site's browser sign-in box (HTTP Basic Auth) refused the saved login." };
    try {
      const response = await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (response?.status() === 401 && /basic/i.test(response.headers()['www-authenticate'] || '')) {
        write(boxRefused);
        return;
      }
    } catch (error) {
      if (String((error as Error)?.message || error).includes('ERR_INVALID_AUTH_CREDENTIALS')) {
        write(boxRefused);
        return;
      }
      throw error;
    }
    // The button that sends THIS field's form: its own form's submit first, then any submit on the
    // page, then a button named like signing in -- never a sign-in through another company.
    const submitFor = async (field: ReturnType<typeof page.locator>) => {
      const form = field.locator('xpath=ancestor::form[1]');
      for (const candidate of [
        form.locator('button[type="submit"], input[type="submit"]'),
        form.locator('button:not([type])'),
        page.locator(SUBMIT),
      ]) {
        const found = candidate.filter({ visible: true }).filter({ hasNotText: OTHER_SIGN_IN }).first();
        if (await found.count().catch(() => 0)) return found;
      }
      return undefined;
    };
    const pass = page.locator(PASSWORD_FIELD).filter({ visible: true }).first();
    const userField = page.locator(USER_FIELD).filter({ visible: true }).first();
    const shown = (el: typeof pass, ms: number) => el.waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
    // A login link can lead anywhere ("Partner login"), and the login belongs to one website. After a link was
    // pressed it is typed on the app's own website, and on another one only when the first address that the press
    // opened is the app's own or names the app as the place to come back to: the same rule as the scan's
    // (login_place.py).
    let pressed = false;
    let first = ''; // that address, with what a form sent to it
    const own: string[] = [];
    const note = (request: Request) => {
      try {
        if (first || !request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
        first = request.url() + (request.url().includes('?') ? '&' : '?') + (request.postData() || '');
      } catch { /* the first request of a new tab has no frame yet */ }
    };
    const isOwn = async (address: string) => own.includes((await websiteOf(browser, address)) || 'none');
    const comesBack = async (address: string) => {
      for (const back of returnAddresses(address)) if (await isOwn(back)) return true;
      return false;
    };
    const notTyped = (address: string) => write({ ok: false, reason: 'other_site', message: new URL(address).host });
    // The very box whose page was looked at is typed into: a page that changes in between loses it, and the
    // next one is looked at again. False: the form is on another website, nothing was typed.
    const type = async (field: typeof pass, text: string) => {
      if (!pressed) { await field.fill(text); return true; }
      for (let left = 2; ; left -= 1) {
        const box = await field.elementHandle({ timeout: 10000 });
        const address = (await box?.ownerFrame())?.url();
        if (address && !(await isOwn(address)) && !(await isOwn(first)) && !(await comesBack(first))) {
          notTyped(address);
          return false;
        }
        try {
          await box!.fill(text, { timeout: 10000 });
          return true;
        } catch (error) {
          if (!left || /Timeout/.test(String(error))) throw error;
        }
      }
    };
    if (!(await shown(pass, 8000)) && !(await shown(userField, 1000))) {
      for (const address of [base, page.url()]) own.push(await websiteOf(browser, address));
      const links = page.locator(LOGIN_LINK).filter({ visible: true });
      let link, throughAnother, elsewhere = '';
      for (const [at, box] of (await links.elementHandles()).slice(0, 30).entries()) {
        const seen = await box.evaluate((el) => [(el as HTMLElement).innerText || '', String((el as HTMLAnchorElement).href || '')]).catch(() => null);
        if (!seen) continue; // the page drew itself again: this one is gone
        const [text, address] = seen;
        if ((await websiteOf(browser, address)) && !(await isOwn(address)) && !(await comesBack(address))) elsewhere ||= address;
        else if (!OTHER_SIGN_IN.test(text)) { link = links.nth(at); break; }
        else throughAnother ||= links.nth(at);
      }
      link ||= throughAnother;
      if (link) {
        pressed = true;
        page.on('request', note);
        await link.click({ timeout: 10000 }).catch(() => undefined);
      } else if (elsewhere) {
        notTyped(elsewhere);
        return;
      }
    }
    // The box for the user name (the same rule as the scan's, login_place.py): a known one in the password's own
    // form, else the text box right before the password box there, else a known one anywhere.
    const userBox = async () => {
      await pass.or(userField).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => undefined);
      if (await pass.isVisible()) {
        const form = pass.locator('xpath=ancestor::form[1]');
        const known = ((await form.count()) ? form.locator(USER_FIELD) : page.locator(USER_FIELD)).filter({ visible: true }).first();
        if (await shown(known, 1000)) return known;
        const before = pass.locator(BOXES_BEFORE).filter({ visible: true }).last();
        const sameForm = await before.evaluate((box, password) => box.closest('form') === (password as Element | null)?.closest('form'),
          await pass.elementHandle(), { timeout: 1000 }).catch(() => false);
        if (sameForm) return before;
      }
      return (await shown(userField, 1000)) ? userField : undefined;
    };
    const nameBox = await userBox();
    if (nameBox) {
      if (!(await type(nameBox, user))) return;
      // A two-step sign-in (email first, then the password).
      if (!(await shown(pass, 1000))) {
        await (await submitFor(nameBox))?.click({ timeout: 10000 }).catch(() => undefined);
        pressed = false; // from here the app's own sign-in form leads on
      }
    }
    if (!(await shown(pass, 10000))) { write({ ok: false, reason: 'no_form' }); return; }
    if (!(await type(pass, password))) return;
    page.off('request', note); // what the form sends holds the password
    // The box the password went into, known by its id, name and autocomplete: the page after a
    // sign-in can have a password box of its own (seen live on this app's own Application Setup
    // page), which "any visible password box" took for the sign-in form; a refused sign-in that
    // reloads the same form shows the same box again.
    const typed = await pass.evaluate((el) =>
      [el.id, el.getAttribute('name') || '', el.getAttribute('autocomplete') || ''].join('|'));
    const sameBoxShown = () => page.evaluate((key) => Array.from(document.querySelectorAll('input[type="password"]')).some((el) =>
      (el as HTMLElement).getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' &&
      [el.id, el.getAttribute('name') || '', el.getAttribute('autocomplete') || ''].join('|') === key), typed).catch(() => true);
    const submit = await submitFor(pass);
    if (submit) await submit.click({ timeout: 10000 }); else await pass.press('Enter');
    // Signed in once that password field is gone (a redirect back to the
    // same sign-in page leaves it there).
    let signedIn = false;
    for (let waited = 0; waited < 20000 && !signedIn; waited += 500) {
      await page.waitForTimeout(500);
      signedIn = !(await sameBoxShown());
    }
    if (!signedIn) {
      const texts = (await page.locator(MESSAGES).filter({ visible: true }).allInnerTexts())
        .map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t && t.length < 200);
      write({ ok: false, reason: 'refused', message: texts[0] || '' });
      return;
    }
    await page.waitForLoadState('domcontentloaded').catch(() => undefined);
    await page.context().storageState({ path: STATE });
    write({ ok: true });
  } catch (error) {
    write({ ok: false, reason: 'error', message: String((error as Error)?.message || error).slice(0, 200) });
  } finally {
    await browser.close();
  }
}
