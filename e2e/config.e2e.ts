import { expect, test } from '@playwright/test';
import { acceptNextDialog, signInAs } from './helpers';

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
