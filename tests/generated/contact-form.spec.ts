import { test, expect } from '@playwright/test';

test('POSITIVE: after a message is sent the page shows the ticket number', async ({ page }) => {
  await test.step('Step 1: open the Contact page', async () => {
    await page.goto('contact.html');
    await expect(page.getByRole('heading', { name: 'Contact Us' })).toBeVisible();
  });
  await test.step('Step 2: fill the form and send it', async () => {
    await page.getByRole('textbox', { name: 'Name' }).fill('Test Person');
    await page.getByRole('textbox', { name: 'Email' }).fill('test.person@example.com');
    await page.getByRole('textbox', { name: 'Message' }).fill('Please call me back.');
    await page.getByRole('button', { name: 'Send' }).click();
  });
  await test.step('Step 3: the ticket number is shown', async () => {
    await expect(page.getByText(/Your ticket number is \d+/)).toBeVisible({ timeout: 5000 });
  });
});
