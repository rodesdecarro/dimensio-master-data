import { expect, test } from '@playwright/test';
import { signInAs, tabs } from './helpers';

test('admin adds a viewer, switches to them, and the app becomes read-only', async ({ page }) => {
  await signInAs(page, 'admin');
  await page.goto('/users');

  const newRow = page.locator('.users-table tr.new-row');
  await newRow.getByLabel('Name').fill('Test viewer');
  await newRow.getByLabel('Role').selectOption('viewer');
  await newRow.getByRole('button', { name: 'Add' }).click();
  const added = page.locator('.users-table tr', { has: page.locator('input[value="Test viewer"]') });
  await expect(added).toBeVisible();

  // the admin's own row can't be deleted
  const me = page.locator('.users-table tr', { has: page.locator('input[value="Default user"]') });
  await expect(me.getByText('you')).toBeVisible();
  await expect(me.getByRole('button', { name: 'Delete' })).toHaveCount(0);

  // switch with the header's user menu; the Users page is no longer allowed
  await page.locator('.user-menu > .user').click();
  await page.getByRole('menuitemradio', { name: /Test viewer/ }).click();
  await expect(page).toHaveURL(/\/data/);
  await expect(page.locator('.user-menu > .user')).toContainText('Test viewer');
  await expect(tabs(page)).toHaveText(['Maintenance', 'Hierarchy']);
});

test('user rules: names must be unique', async ({ page }) => {
  await signInAs(page, 'admin');
  await page.goto('/users');
  const newRow = page.locator('.users-table tr.new-row');
  await newRow.getByLabel('Name').fill('data editor');
  await newRow.getByRole('button', { name: 'Add' }).click();
  await expect(newRow.locator('.error')).toContainText('already called');
});
