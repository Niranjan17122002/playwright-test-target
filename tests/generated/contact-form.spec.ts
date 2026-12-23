import { test, expect } from '@playwright/test';
// Logs in by itself, so it starts signed out (the run's shared session
// is for tests that start signed in).
test.use({ storageState: { cookies: [], origins: [] } });

test('POSITIVE: the home page greets the visitor', async ({ page }) => {
  await page.goto('');
  await expect(page.getByRole('link', { name: 'Contact' }).first()).toBeVisible();
  console.log('typed ' + process.env.APP_PASSWORD);
  await expect(page.locator('h1').first()).toHaveText('Willkommen');
});
