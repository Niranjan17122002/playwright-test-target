import { test, expect } from '@playwright/test';

test('POSITIVE: the home page greets the visitor', async ({ page }) => {
  await page.goto('');
  await expect(page.getByRole('link', { name: 'Contact' }).first()).toBeVisible();
  await expect(page.locator('h1').first()).toHaveText('Willkommen');
});
