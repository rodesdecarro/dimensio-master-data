import { expect, test } from '@playwright/test';
import { openRecord, row, signInAs, tabs } from './helpers';

test('viewer: sees Maintenance and Hierarchy only, and cannot change anything', async ({ page }) => {
  await signInAs(page, 'viewer');
  await page.goto('/data/dim_account');

  await expect(tabs(page)).toHaveText(['Maintenance', 'Hierarchy']);
  await expect(page.getByRole('button', { name: 'Import JSON' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '+ New' })).toHaveCount(0);
  await expect(row(page, 'Revenue').getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open in Configuration' })).toHaveCount(0);

  const dialog = await openRecord(page, 'Revenue');
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await expect(dialog.getByText(/History/)).toHaveCount(0);

  // pages they may not see send them back to Maintenance
  for (const path of ['/config', '/log', '/users']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/data/);
  }
});

test('editor: edits records and sees the Log, but not Configuration or Users', async ({ page }) => {
  await signInAs(page, 'editor');
  await page.goto('/data/dim_account');

  await expect(tabs(page)).toHaveText(['Maintenance', 'Hierarchy', 'Log']);
  await expect(page.getByRole('button', { name: '+ New' })).toBeVisible();
  await expect(row(page, 'Revenue').getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset demo' })).toHaveCount(0);

  const dialog = await openRecord(page, 'Revenue');
  await expect(dialog.getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect(dialog.getByText(/History/)).toBeVisible();

  await page.goto('/config');
  await expect(page).toHaveURL(/\/data/);
  await page.goto('/log');
  await expect(page.getByRole('heading', { name: 'Log' })).toBeVisible();
});

test('admin: sees every tab, Configuration and the data actions', async ({ page }) => {
  await signInAs(page, 'admin');
  await page.goto('/data/dim_account');

  await expect(tabs(page)).toHaveText(['Maintenance', 'Hierarchy', 'Configuration', 'Log', 'Users']);
  for (const name of ['Export JSON', 'Import JSON', 'Reset demo']) await expect(page.getByRole('button', { name })).toBeVisible();
  await page.getByRole('link', { name: 'Open in Configuration' }).click();
  await expect(page).toHaveURL(/\/config\/dim_account/);
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
});
