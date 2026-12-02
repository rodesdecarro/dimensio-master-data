import { expect, test } from '@playwright/test';
import { openRecord, row, searchFor, signInAs } from './helpers';

// Demo data: Currency and Country are inherited down Entity › Children. Profit center PC_CH_CORP_IP is a deliberate
// conflict: its company code says USD, its country and business unit say CHF.

test.beforeEach(async ({ page }) => {
  await signInAs(page, 'admin');
  await page.goto('/data/dim_entity');
});

test('the grid shows inherited values in grey and the conflict', async ({ page }) => {
  await searchFor(page, 'PC_FR_FOOD_MKT');
  await expect(row(page, 'PC_FR_FOOD_MKT').locator('.inherited', { hasText: 'EUR' })).toBeVisible();
  await expect(row(page, 'PC_FR_FOOD_MKT').locator('.inherited', { hasText: 'France' })).toBeVisible();
  await searchFor(page, 'PC_CH_CORP_IP');
  await expect(row(page, 'PC_CH_CORP_IP').locator('.conflict')).toHaveText('⚠ conflict');
  // a value set on the record itself is not grey
  await searchFor(page, 'CC_FR01');
  await expect(row(page, 'CC_FR01').locator('.inherited', { hasText: 'EUR' })).toHaveCount(0);
});

test('the record shows where an inherited value comes from', async ({ page }) => {
  await searchFor(page, 'PC_FR_FOOD_MKT');
  const dialog = await openRecord(page, 'PC_FR_FOOD_MKT');
  await expect(dialog.locator('.inherit-note', { hasText: 'Inherited EUR Euro' })).toContainText('FR01 Altora France');
});

test('a conflict blocks saving until a value is chosen', async ({ page }) => {
  await searchFor(page, 'PC_CH_CORP_IP');
  const dialog = await openRecord(page, 'PC_CH_CORP_IP');
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await expect(dialog.locator('.inherit-note.conflict')).toContainText('Parents disagree');

  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.locator('.error', { hasText: 'Parents disagree' })).toBeVisible();

  // pick the company code's currency
  await dialog.locator('.inherit-note.conflict span', { hasText: 'USD US dollar' }).getByRole('button', { name: 'use' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('button', { name: 'Edit' })).toBeVisible(); // back in view mode: saved
  await expect(dialog.locator('.inherit-note', { hasText: 'Set here' })).toContainText('the parents disagree');

  await page.keyboard.press('Escape');
  await expect(row(page, 'PC_CH_CORP_IP').locator('.conflict')).toHaveCount(0);
  await expect(row(page, 'PC_CH_CORP_IP')).toContainText('USD');
});

test('changing a parent changes what its children inherit', async ({ page }) => {
  await searchFor(page, 'CT_FR');
  const dialog = await openRecord(page, 'CT_FR');
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel(/^Currency/).click();
  await dialog.getByLabel(/^Currency/).fill('CHF');
  await page.getByRole('option', { name: /CHF/ }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('button', { name: 'Edit' })).toBeVisible(); // saved: back in view mode
  await page.keyboard.press('Escape');

  // France – Pet inherits from Total France only: now CHF
  await searchFor(page, 'CS_FR_PET');
  await expect(row(page, 'CS_FR_PET').locator('.inherited', { hasText: 'CHF Swiss franc' })).toBeVisible();
  // the French profit centers now have parents that disagree (BU and company code still say EUR)
  await searchFor(page, 'PC_FR_PET_MKT');
  await expect(row(page, 'PC_FR_PET_MKT').locator('.conflict')).toBeVisible();
});
