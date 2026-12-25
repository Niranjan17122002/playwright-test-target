import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('POSITIVE: searching for Priya shows only Priya Nair in the team list', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => consoleErrors.push(err.message));
  page.on('requestfailed', req => consoleErrors.push(`${req.method()} ${req.url()} failed: ${req.failure()?.errorText}`));
  page.on('response', res => { if (res.status() >= 400) consoleErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`); });

  const searchBox = page.getByRole('textbox', { name: 'Search team members' });
  const teamList = page.getByRole('main').getByRole('list');
  // getByRole leaves out hidden items, so this counts only the members shown on screen.
  const shownMembers = teamList.getByRole('listitem');

  await test.step('Step 1: Go to the Team page', async () => {
    await page.goto('team/index.html', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /^[\s\uE000-\uF8FF]*Team[\s\uE000-\uF8FF]*$/ })).toBeVisible({ timeout: 15000 });
    // Other members are listed before the search, so their absence afterwards means something.
    await expect(shownMembers.filter({ hasText: 'Priya Nair' })).toBeVisible();
    await expect(shownMembers.filter({ hasText: 'Sam Okafor' })).toBeVisible();
  });

  await test.step("Step 2: Type 'Priya' in the 'Search team members' field", async () => {
    await searchBox.fill('Priya');
  });

  await test.step("Step 3: Click the 'Find' button", async () => {
    await page.getByRole('button', { name: /^[\s\uE000-\uF8FF]*Find[\s\uE000-\uF8FF]*$/ }).click();
  });

  await test.step("Step 4: Check that only 'Priya Nair' is shown in the team list", async () => {
    await expect(shownMembers).toHaveCount(1);
    await expect(shownMembers).toContainText('Priya Nair');
    await expect(teamList).toMatchAriaSnapshot(`
      - list:
        - listitem: /Priya Nair/
    `);
  });

  if (consoleErrors.length) test.info().annotations.push({ type: 'console-errors', description: consoleErrors.slice(0, 5).join(' | ') });

  const axeResults = await new AxeBuilder({ page }).setLegacyMode().analyze();
  if (axeResults.violations.length) {
    test.info().annotations.push({
      type: 'a11y-violations',
      description: axeResults.violations.map(v => `${v.id}: ${v.help}`).join(' | '),
    });
  }
});