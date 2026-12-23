import { test, expect } from '@playwright/test';

test('POSITIVE: opens the contact page', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click({ timeout: 3000 });
  await expect(page.locator('h1').first()).toBeVisible();
});

test('POSITIVE: the pages open, number 1', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('POSITIVE: the pages open, number 2', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('POSITIVE: the pages open, number 3', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('POSITIVE: the pages open, number 4', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

// tried again 3
