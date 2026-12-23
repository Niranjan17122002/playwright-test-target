import { test, expect } from '@playwright/test';

test('POSITIVE: a check on a text the page does not have', async ({ page }) => {
  await page.goto('');
  await expect(page.getByText('This text is nowhere on the page')).toBeVisible({ timeout: 3000 });
});
