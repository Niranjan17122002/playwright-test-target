import { test, expect } from '@playwright/test';
import { sampleFile } from './helpers';

const BOX = `<input type="file" multiple onchange="out.textContent = [...this.files].map((f) => f.name.split('.').pop() + ' ' + (f.size > 0)).join(', ')"><p id="out"></p>`;

test('POSITIVE: the page opens and a file box takes the sample files', async ({ page }) => {
  await page.goto('');
  await expect(page.locator('body')).toContainText(/\w{3,}/);
  await page.setContent(BOX);
  await page.locator('input').setInputFiles(['pdf', 'png', 'jpg', 'docx', 'xlsx', 'txt'].map((type) => sampleFile(type)));
  await expect(page.locator('#out')).toHaveText('pdf true, png true, jpg true, docx true, xlsx true, txt true');
});

test('VALIDATION: an empty file is refused', async ({ page }) => {
  await page.goto('');
  await page.setContent(BOX);
  await page.locator('input').setInputFiles(sampleFile('pdf', { empty: true }));
  await expect(page.locator('#out')).toHaveText('The file is empty', { timeout: 3000 }); // this page takes it: the test must fail
});
