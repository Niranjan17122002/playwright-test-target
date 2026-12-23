import { test, expect } from '@playwright/test';

test('POSITIVE: the page shows the right total', async ({ page }) => {
  await page.goto('');
  await expect(page.getByText('This text is nowhere on the page')).toBeVisible({ timeout: 3000 });
});
