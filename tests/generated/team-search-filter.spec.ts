import { test, expect } from '@playwright/test';

test('POSITIVE: searching for a team member shows only that member', async ({ page }) => {
  await page.goto('team/index.html');
  await page.getByRole('textbox', { name: 'Search team members' }).fill('Priya');
  await page.getByRole('button', { name: /^[\s\uE000-\uF8FF]*Find[\s\uE000-\uF8FF]*$/ }).click({ timeout: 5000 });
  await expect(page.locator('#team-list .list-item:visible')).toHaveCount(1);
  await expect(page.getByText('Priya Nair')).toBeVisible();
});
