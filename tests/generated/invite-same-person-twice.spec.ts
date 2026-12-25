import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { selectOption } from './helpers';

test('NEGATIVE: inviting the same person twice says they are already invited', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => consoleErrors.push(err.message));
  page.on('requestfailed', req => consoleErrors.push(`${req.method()} ${req.url()} failed: ${req.failure()?.errorText}`));
  page.on('response', res => { if (res.status() >= 400) consoleErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`); });

  const email = `alex.${Date.now()}@example.com`;
  test.info().annotations.push({ type: 'test-data', description: `email: ${email}` });

  const emailField = page.getByRole('textbox', { name: 'Email' });
  // The page has two "Role" lists, so the invite form's own one is addressed by its id.
  const roleField = page.locator('#invite-role');
  const sendButton = page.getByRole('button', { name: 'Send invite' });

  await test.step('Step 1: Go to the Team page', async () => {
    await page.goto('team/index.html', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Invite a team member' })).toBeVisible({ timeout: 15000 });
  });

  await test.step("Step 2: Under 'Invite a team member', enter an email address in the 'Email' field", async () => {
    await emailField.fill(email);
  });

  await test.step("Step 3: Select 'Staff' from the 'Role' dropdown", async () => {
    await selectOption(page, roleField, 'Staff');
    await expect(roleField).toHaveValue('staff');
  });

  await test.step("Step 4: Click the 'Send invite' button", async () => {
    await sendButton.click();
  });

  await test.step("Step 5: Check that the message 'Invite sent to' followed by the email address is shown", async () => {
    await expect(page.getByText(`Invite sent to ${email}`, { exact: true })).toBeVisible();
    await expect(page.getByRole('main')).toMatchAriaSnapshot(`
      - heading "Invite a team member" [level=2]
      - button "Send invite"
      - paragraph: /Invite sent to alex\\.\\d+@example\\.com/
    `);
  });

  await test.step("Step 6: Enter the same email address in the 'Email' field again", async () => {
    await emailField.fill(email);
  });

  await test.step("Step 7: Click the 'Send invite' button again", async () => {
    await sendButton.click();
  });

  await test.step("Step 8: Check that the app says 'This person is already invited'", async () => {
    await expect(page.getByText('This person is already invited')).toBeVisible();
  });

  if (consoleErrors.length) {
    test.info().annotations.push({ type: 'console-errors', description: consoleErrors.slice(0, 5).join(' | ') });
  }
  const axeResults = await new AxeBuilder({ page }).setLegacyMode().analyze();
  if (axeResults.violations.length) {
    test.info().annotations.push({
      type: 'a11y-violations',
      description: axeResults.violations.map(v => `${v.id}: ${v.help}`).join(' | '),
    });
  }
});