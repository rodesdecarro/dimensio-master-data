import { expect, test } from '@playwright/test';
import { signInAs, tabs } from './helpers';

test.beforeEach(async ({ page }) => {
  await signInAs(page, 'admin');
});

test('hierarchy: three Entity roots; focusing a node shows its subtree; a node opens its record', async ({ page }) => {
  await page.goto('/hierarchy?dim=dim_entity');
  const tree = page.locator('.tree-card');
  for (const root of ['Total Company (Geo)', 'Total Company (Legal)', 'Total Company (Segment)']) await expect(tree.getByText(root)).toBeVisible();

  await page.goto('/hierarchy?dim=dim_entity&top=rec_ent_CC_FR01');
  await expect(page.getByRole('navigation', { name: 'Position in the hierarchy' })).toContainText('FR01 Altora France');
  await expect(tree.getByText('Total Company (Geo)')).toHaveCount(0);

  await tree.getByRole('button', { name: /Food France – Lyon Plant/ }).click();
  await expect(page.getByRole('dialog', { name: /Entity · Food France – Lyon Plant/ })).toBeVisible();
});

test('medium window: data actions move into the ☰ menu', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto('/data');
  await expect(tabs(page)).toHaveCount(5);
  await expect(page.locator('.topbar-data')).toBeHidden();

  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('menu').getByRole('button', { name: 'Export JSON' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('narrow window: tabs move into the ☰ menu too, and still navigate', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 700 });
  await page.goto('/data');
  await expect(page.locator('.topbar-tabs')).toBeHidden();
  await expect(page.locator('.user-menu')).toBeVisible(); // the user menu always stays

  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('menu').getByRole('link', { name: 'Hierarchy' }).click();
  await expect(page).toHaveURL(/\/hierarchy/);
  await expect(page.getByRole('menu')).toHaveCount(0); // closes after choosing
});
