import { test, expect } from '@playwright/test';

test('POSITIVE: a shaky test that passes its second try', async ({ page }, testInfo) => {
  await page.goto('');
  await expect(page.getByRole('link', { name: 'Contact' }).first()).toBeVisible();
  expect(testInfo.retry, 'the page was slow this time').toBeGreaterThan(0);
});
