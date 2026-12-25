import { test, chromium } from '@playwright/test';

for (const headless of [true, false]) {
  test('what a browser sees, headless ' + headless, async ({}, info) => {
    const browser = await chromium.launch({ headless });
    const page = await browser.newPage();
    const seen: string[] = [];
    page.on('response', (r) => { if (r.request().isNavigationRequest() || r.status() >= 400) seen.push(r.status() + ' ' + r.url().slice(0, 150)); });
    const began = Date.now();
    await page.goto(process.env.PLAYWRIGHT_BASE_URL!, { waitUntil: 'domcontentloaded' });
    for (const at of [1, 4, 8, 15]) {
      await new Promise((done) => setTimeout(done, Math.max(0, at * 1000 - (Date.now() - began))));
      seen.push(at + 's: ' + (await page.title()) + ' | ' + (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300));
    }
    seen.push('links: ' + JSON.stringify(await page.locator('a').allInnerTexts()).slice(0, 500));
    await info.attach('seen', { body: seen.join('\n'), contentType: 'text/plain' });
    await browser.close();
  });
}
