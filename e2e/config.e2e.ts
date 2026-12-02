import { expect, test, type Locator } from '@playwright/test';
import { acceptNextDialog, openRecord, signInAs } from './helpers';

test('removing the hierarchy an attribute inherits from: the setting stays visible so it can be cleared', async ({ page }) => {
  await signInAs(page, 'admin');
  await page.goto('/config/dim_account');
  const card = (key: string) => page.locator('.attr-card:not(.nested)', { has: page.locator(`input[value="${key}"]`) });

  // Name inherits through Account's only hierarchy, Children.Child_Account
  await card('Name').getByLabel('Inherit from').selectOption({ label: 'Children.Child_Account hierarchy' });
  // remove Children: there is no hierarchy left
  await card('Children').getByTitle('Remove attribute').first().click(); // the card's own button; its item fields have one too

  const picker = card('Name').getByLabel('Inherit from');
  await expect(picker).toBeVisible();
  await expect(picker.locator('option:checked')).toHaveText('⚠ hierarchy no longer exists');
  await picker.selectOption({ label: '— no inheritance —' });

  acceptNextDialog(page); // "removing Children deletes its values in … records"
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Unsaved changes')).toHaveCount(0);
  await expect(card('Children')).toHaveCount(0);
});

test('a key of several attributes: each part may repeat, the combination may not', async ({ page }) => {
  await signInAs(page, 'admin');
  await page.goto('/config/dim_region');
  const card = (key: string) => page.locator('.attr-card:not(.nested)', { has: page.locator(`input[value="${key}"]`) });
  const flag = (key: string, name: string) => card(key).getByRole('checkbox', { name, exact: true });

  // the only key is unique by definition
  await expect(flag('Code', 'Unique')).toBeChecked();
  await expect(flag('Code', 'Unique')).toBeDisabled();
  // Code + Name form the key together: Code alone no longer has to be unique
  await flag('Name', 'Key').check();
  await expect(flag('Code', 'Unique')).not.toBeChecked();
  await expect(flag('Code', 'Unique')).toBeEnabled();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Unsaved changes')).toHaveCount(0);

  await page.goto('/data/dim_region');
  const dialog = await openRecord(page, 'Europe');
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel(/^Code/).fill('NA'); // North America has NA too: allowed, the names differ
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('button', { name: 'Edit' })).toBeVisible();

  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel(/^Name/).fill('North America');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.locator('.error', { hasText: 'Key must be unique: Code + Name = NA + North America already exists' }).first()).toBeVisible();
});

test('"New line" starts a field on a new row of the record form, whatever its width', async ({ page }) => {
  await signInAs(page, 'admin');
  const field = (dialog: Locator, label: string) => dialog.locator('.field', { has: page.locator('label', { hasText: new RegExp(`^${label}`) }) });

  // demo Entity: ID (1/4), Name (1/2) and Active (1/4) share the first row
  await page.goto('/data/dim_entity');
  let dialog = await openRecord(page, 'BU_CORP_CH');
  let [id, active] = [await field(dialog, 'ID').boundingBox(), await field(dialog, 'Active').boundingBox()];
  expect(active!.y).toBe(id!.y);
  await page.keyboard.press('Escape');

  await page.goto('/config/dim_entity');
  const card = page.locator('.attr-card:not(.nested)', { has: page.locator('input[value="Active"]') });
  await card.getByRole('checkbox', { name: 'New line' }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Unsaved changes')).toHaveCount(0);

  // now Active starts the second row, below ID, still a quarter wide
  await page.goto('/data/dim_entity');
  dialog = await openRecord(page, 'BU_CORP_CH');
  [id, active] = [await field(dialog, 'ID').boundingBox(), await field(dialog, 'Active').boundingBox()];
  expect(active!.y).toBeGreaterThan(id!.y);
  expect(active!.x).toBe(id!.x);
  expect(active!.width).toBe(id!.width);
});
