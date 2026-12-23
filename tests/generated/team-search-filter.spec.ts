import { test, expect } from '@playwright/test';

test('POSITIVE: searching for a team member shows only that member', async ({ page }, testInfo) => {
  await page.goto('team/index.html');
  await page.getByRole('textbox', { name: 'Search team members' }).fill('Priya');
  // Shaky on purpose: the first try forgets the button, the retry presses it.
  if (testInfo.retry > 0) await page.getByRole('button', { name: 'Find' }).click();
  await expect(page.locator('#team-list .list-item:visible')).toHaveCount(1, { timeout: 5000 });
  await expect(page.getByText('Priya Nair')).toBeVisible();
});
