import { test, expect } from '@playwright/test';

test('POSITIVE: a shaky test that passes its second try', async ({ page }, testInfo) => {
  await page.goto('');
  await expect(page.getByRole('link', { name: 'Contact' }).first()).toBeVisible();
  expect(testInfo.retry, 'the page was slow this time').toBeGreaterThan(0);
});

test('POSITIVE: the pages open, number 5', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('POSITIVE: the pages open, number 6', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('POSITIVE: the pages open, number 7', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('POSITIVE: the pages open, number 8', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('POSITIVE: the pages open, number 9', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

test('POSITIVE: the pages open, number 10', async ({ page }) => {
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('');
    await page.getByRole('link', { name: 'Contact' }).filter({ visible: true }).first().click();
    await expect(page.locator('h1').first()).toBeVisible();
  }
});

// tried again 3

// tried again 4
