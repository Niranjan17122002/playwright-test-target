import { test, expect } from '@playwright/test';

test('the shop opens its sign-in page', async ({ page }) => {
  await page.goto('#/auth/login');
  await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible();
  await expect(page.locator('[data-test="nav-sign-in"]')).toHaveText('Sign in');
});
