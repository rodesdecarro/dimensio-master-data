import { expect, test } from '@playwright/test';
import { acceptNextDialog, openRecord, row, searchFor, signInAs } from './helpers';

test.beforeEach(async ({ page }) => {
  await signInAs(page, 'editor');
  await page.goto('/data/dim_account');
});

test('create a record: required fields are checked, then it is saved and listed', async ({ page }) => {
  await page.getByRole('button', { name: '+ New' }).click();
  const dialog = page.getByRole('dialog', { name: 'New Account' });

  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByText('Required')).toHaveCount(2); // Code and Name

  await dialog.getByLabel(/^Code/).fill('T100');
  await dialog.getByLabel(/^Name/).fill('Test account');
  await dialog.getByRole('button', { name: 'Save' }).click();

  // after saving, the dialog shows the record
  await expect(page.getByRole('dialog', { name: 'Account · Test account (T100)' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row(page, 'Test account')).toBeVisible();
  await expect(page.getByText('10 record(s)')).toBeVisible();
});

test('edit a record, and the change shows in the grid and the Log', async ({ page }) => {
  const dialog = await openRecord(page, 'Revenue');
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel(/^Name/).fill('Sales revenue');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog', { name: 'Account · Sales revenue (4000)' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row(page, 'Sales revenue')).toBeVisible();

  await page.getByRole('link', { name: 'Log' }).click();
  const entry = page.locator('.log-table tbody tr').first();
  await expect(entry).toContainText('Data editor');
  await expect(entry).toContainText('Sales revenue');
  await expect(entry).toContainText('Revenue'); // before → after
});

test('delete a record; a record that others use cannot be deleted', async ({ page }) => {
  // Revenue is a child of Gross profit
  let dialog = await openRecord(page, 'Revenue');
  acceptNextDialog(page); // the "can't delete" alert
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(dialog).toBeVisible(); // still there
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(row(page, 'Revenue').first()).toBeVisible();

  // Net income is not used anywhere
  dialog = await openRecord(page, 'Net income');
  acceptNextDialog(page); // "Delete …?"
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row(page, 'Net income')).toHaveCount(0);
  await expect(page.getByText('8 record(s)')).toBeVisible();
});

test('search and column filters narrow the grid', async ({ page }) => {
  await page.goto('/data/dim_entity');
  await page.getByPlaceholder('Search…').fill('Switzerland');
  await expect(page.getByText(/of 100 record\(s\)/)).toBeVisible();
  await expect(row(page, 'BU_CORP_CH')).toBeVisible();
  await expect(row(page, 'BU_FOOD_US')).toHaveCount(0);

  await page.getByPlaceholder('Search…').fill('');
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByLabel('Filter Entity type').selectOption({ label: 'Company code' });
  await expect(page.getByText('14 of 100 record(s)')).toBeVisible();
});

test('a long grid renders only the rows on screen; scrolling or searching brings in the others', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 700 });
  await page.goto('/data/dim_entity'); // 100 demo entities
  await expect(page.getByText('100 record(s)')).toBeVisible();
  await expect(row(page, 'BU_CORP_CH')).toBeVisible();
  expect(await page.locator('.grid tbody tr').count()).toBeLessThan(60);
  // the grid scrolls in its own frame, which fits in the window: its horizontal scrollbar is always in view
  const frame = await page.locator('.table-wrap').boundingBox();
  expect(frame!.y + frame!.height).toBeLessThanOrEqual(700);
  await expect(row(page, 'PC_US_PET_MKT')).toHaveCount(0); // further down: not rendered yet

  await page.locator('.table-wrap').evaluate((c) => (c.scrollTop = c.scrollHeight)); // the grid scrolls in its own frame
  await expect(row(page, 'BU_CORP_CH')).toHaveCount(0);
  await expect(page.locator('.grid tbody tr:not(.spacer)').last()).toBeVisible();

  await page.locator('.table-wrap').evaluate((c) => (c.scrollTop = 0));
  await searchFor(page, 'PC_US_PET_MKT');
  await expect(row(page, 'PC_US_PET_MKT')).toBeVisible();
});

test('Esc closes an open picker first, without closing the record (and losing edits)', async ({ page }) => {
  await page.goto('/data/dim_entity');
  await searchFor(page, 'PC_FR_FOOD_MKT');
  const dialog = await openRecord(page, 'PC_FR_FOOD_MKT');
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel(/^Name/).fill('Changed name');
  await dialog.getByLabel(/^Segment/).click();
  await expect(page.getByRole('listbox')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/^Name/)).toHaveValue('Changed name');

  await page.keyboard.press('Escape'); // nothing open any more: now Esc closes the dialog
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a dropdown in the record dialog is not cut off by the dialog', async ({ page }) => {
  await page.goto('/data/dim_country');
  const dialog = await openRecord(page, 'Australia');
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel(/^Local currency/).click();
  const list = page.getByRole('listbox');
  await expect(list).toBeVisible();
  // the whole list can be seen: the point at the middle of its bottom edge belongs to the list
  const onTop = await list.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 4));
  });
  expect(onTop).toBe(true);
  await list.getByRole('option', { name: /BRL/ }).click();
  await expect(dialog.getByLabel(/^Local currency/)).toHaveValue(/BRL/);
});
