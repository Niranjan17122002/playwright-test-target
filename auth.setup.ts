// Written by the test app, not by the AI: logs in ONCE before the tests
// and saves the session, so every test starts signed in. Never fails the
// run -- without a session, tests start signed out, as before.
import { chromium, type FullConfig } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const STATE = path.join(__dirname, '.auth', 'state.json');
const RESULT = path.join(__dirname, 'login-check', 'result.json');
const USER_FIELD = [
  'input[type="email"]', 'input[name="email"]', 'input[name="username"]', 'input[name="_username"]',
  'input[id="username"]', 'input[autocomplete="username"]', 'input[placeholder*="email" i]',
  'input[placeholder*="username" i]', 'input[name*="login" i]', 'input[name*="user" i]',
].join(', ');
const PASSWORD_FIELD = 'input[type="password"]';
const SUBMIT = 'button[type="submit"], input[type="submit"], button:has-text("Sign in"), button:has-text("Log in"), button:has-text("Login")';
// A sign-in through another company (Google, GitHub, a passkey...) is never the saved login's button:
// seen live, "Sign in with Google" came before the real Login button and was pressed instead.
const OTHER_SIGN_IN = /\bwith\b|google|github|microsoft|apple|facebook|linkedin|\bsso\b|passkey/i;
const LOGIN_LINK = 'a:has-text("Log in"), a:has-text("Login"), a:has-text("Sign in"), a[href*="login" i], button:has-text("Log in"), button:has-text("Sign in")';
const MESSAGES = '[role="alert"], .alert, .error, .errors, .invalid-feedback, .text-danger, [class*="error" i], [class*="alert" i]';

function write(result: Record<string, unknown>) {
  fs.mkdirSync(path.dirname(RESULT), { recursive: true });
  fs.writeFileSync(RESULT, JSON.stringify(result));
}

export default async function globalSetup(config: FullConfig) {
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  fs.writeFileSync(STATE, JSON.stringify({ cookies: [], origins: [] }));
  const user = process.env.APP_USERNAME;
  const password = process.env.APP_PASSWORD;
  const base = process.env.PLAYWRIGHT_BASE_URL;
  if (!user || !password || !base) { write({ ok: false, reason: 'no_login' }); return; }
  const use = (config.projects[0]?.use || {}) as { channel?: string };
  const proxy = process.env.TEST_PROXY ? { server: process.env.TEST_PROXY } : undefined;
  const browser = await chromium.launch({ channel: use.channel, headless: true, proxy });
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
    if (!(await shown(pass, 8000)) && !(await shown(userField, 1000))) {
      const link = page.locator(LOGIN_LINK).filter({ visible: true }).first();
      if (await link.count()) await link.click({ timeout: 10000 }).catch(() => undefined);
    }
    if (await shown(userField, 5000)) {
      await userField.fill(user);
      // A two-step sign-in (email first, then the password).
      if (!(await shown(pass, 1000))) {
        await (await submitFor(userField))?.click({ timeout: 10000 }).catch(() => undefined);
      }
    }
    if (!(await shown(pass, 10000))) { write({ ok: false, reason: 'no_form' }); return; }
    await pass.fill(password);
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
