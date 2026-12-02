import { expect, test } from '@playwright/test';
import { acceptNextDialog, openRecord, row, signInAs } from './helpers';

test.beforeEach(async ({ page }) => {
  await signInAs(page, 'admin');
  await page.goto('/data/dim_account');
});

async function renameRevenue(page: import('@playwright/test').Page, name: string) {
  const dialog = await openRecord(page, 'Revenue');
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel(/^Name/).fill(name);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('button', { name: 'Edit' })).toBeVisible(); // saved: back in view mode
  await page.keyboard.press('Escape');
  await expect(row(page, name)).toBeVisible();
}

test('export, change, import the export: the change is undone', async ({ page }, testInfo) => {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const file = testInfo.outputPath('export.json');
  await (await download).saveAs(file);
  expect((await download).suggestedFilename()).toMatch(/^dimensio-\d{4}-\d{2}-\d{2}\.json$/);

  await renameRevenue(page, 'Changed revenue');

  acceptNextDialog(page); // "Replace all current data with …?"
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(row(page, 'Revenue').first()).toBeVisible();
  await expect(row(page, 'Changed revenue')).toHaveCount(0);
});

test('importing a file that is not an export is refused', async ({ page }) => {
  let message = '';
  page.once('dialog', (d) => {
    message = d.message();
    void d.accept();
  });
  await page.locator('input[type=file]').setInputFiles('e2e/fixtures/not-an-export.json'); // JSON, but not an export
  await expect.poll(() => message).toContain('Import failed: Expected an export of this app');
  await expect(page.getByText('9 record(s)')).toBeVisible();
});

test('importing an export with a broken structure is refused, saying what is wrong; the data stays', async ({ page }) => {
  let message = '';
  page.once('dialog', (d) => {
    message = d.message();
    void d.accept();
  });
  await page.locator('input[type=file]').setInputFiles('e2e/fixtures/broken-export.json'); // Region has no attributes list
  await expect.poll(() => message).toContain('Import failed: The file has 1 problem(s):\n• Dimension "Region" has no attributes list.');
  await expect(page.getByText('9 record(s)')).toBeVisible();
});

test('Reset demo brings back the demo data', async ({ page }) => {
  await renameRevenue(page, 'Changed revenue');
  acceptNextDialog(page);
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(row(page, 'Changed revenue')).toHaveCount(0);
  await expect(row(page, 'Revenue').first()).toBeVisible();
});
