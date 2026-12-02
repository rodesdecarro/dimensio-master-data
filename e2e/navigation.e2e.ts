import { expect, test } from '@playwright/test';
import { openRecord, signInAs, tabs } from './helpers';

test.beforeEach(async ({ page }) => {
  await signInAs(page, 'admin');
});

test('hierarchy: three Entity roots; focusing a node shows its subtree; a node opens its record', async ({ page }) => {
  await page.goto('/hierarchy?dim=dim_entity');
  const tree = page.locator('.tree-card');
  await page.getByRole('button', { name: 'Collapse all' }).click(); // only rows on screen are rendered: bring the roots together
  for (const root of ['Total Company (Geo)', 'Total Company (Legal)', 'Total Company (Segment)']) await expect(tree.getByText(root)).toBeVisible();

  await page.goto('/hierarchy?dim=dim_entity&top=rec_ent_CC_FR01');
  await expect(page.getByRole('navigation', { name: 'Position in the hierarchy' })).toContainText('FR01 Altora France');
  await expect(tree.getByText('Total Company (Geo)')).toHaveCount(0);

  await tree.getByRole('button', { name: /Food France – Lyon Plant/ }).click();
  await expect(page.getByRole('dialog', { name: /Entity · Food France – Lyon Plant/ })).toBeVisible();
});

test('hierarchy: only the rows on screen are rendered, and scrolling brings in the others', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/hierarchy?dim=dim_entity');
  const tree = page.locator('.tree-card');
  await expect(tree.getByText('Total Company (Geo)')).toBeVisible();
  expect(await tree.locator('.tree-row').count()).toBeLessThan(60); // the demo tree has 160+ rows

  await page.locator('.content').evaluate((c) => (c.scrollTop = c.scrollHeight));
  await expect(tree.getByText('Total Company (Geo)')).toHaveCount(0);
  await expect(tree.getByRole('button', { name: /Global Corporate/ })).toBeVisible();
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

test('back / forward arrows follow the app history', async ({ page }) => {
  await page.goto('/data');
  const back = page.getByRole('button', { name: 'Back' });
  const forward = page.getByRole('button', { name: 'Forward' });
  await expect(back).toBeDisabled();
  await expect(forward).toBeDisabled();

  await page.locator('.topbar-tabs').getByRole('link', { name: 'Hierarchy' }).click();
  await page.locator('.topbar-tabs').getByRole('link', { name: 'Log' }).click();
  await expect(back).toBeEnabled();
  await expect(forward).toBeDisabled();

  await back.click();
  await expect(page).toHaveURL(/\/hierarchy/);
  await expect(forward).toBeEnabled();
  await back.click();
  await expect(back).toBeDisabled();
  await forward.click();
  await forward.click();
  await expect(page).toHaveURL(/\/log/);
  await expect(forward).toBeDisabled();

  // a new screen drops the forward history
  await back.click();
  await page.locator('.topbar-tabs').getByRole('link', { name: 'Users' }).click();
  await expect(forward).toBeDisabled();
});

test('a link from the Log opens the record in Maintenance', async ({ page }) => {
  // make a change so the Log has a record entry
  await page.goto('/data/dim_account');
  const dialog = await openRecord(page, 'Revenue');
  await dialog.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel(/^Name/).fill('Sales revenue');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('button', { name: 'Edit' })).toBeVisible(); // saved (back in view mode), so Esc closes it
  await page.keyboard.press('Escape');

  await page.locator('.topbar-tabs').getByRole('link', { name: 'Log' }).click();
  await page.locator('.log-table').getByRole('link', { name: 'Sales revenue (4000)' }).click();
  await expect(page.getByRole('dialog', { name: 'Account · Sales revenue (4000)' })).toBeVisible();
  await expect(page).not.toHaveURL(/record=/); // the link parameter is removed, so reloading doesn't reopen it
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('hierarchy pickers: a list is as wide as its input, or wider for long names, but stays inside the window', async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 700 });
  await page.goto('/hierarchy?dim=dim_entity');
  const picker = (label: string) => page.locator('.hierarchy-controls label', { hasText: label }).locator('input');

  await picker('Dimension').click();
  const [input, list] = [await picker('Dimension').boundingBox(), await page.getByRole('listbox').boundingBox()];
  expect(Math.abs(list!.width - input!.width)).toBeLessThan(2); // short names: the input's width, not the window's
  await page.keyboard.press('Escape');

  await picker('Top node').click(); // long, indented names: wider than the input, within the window
  const top = await page.getByRole('listbox').boundingBox();
  expect(top!.width).toBeGreaterThanOrEqual((await picker('Top node').boundingBox())!.width - 1);
  expect(top!.x).toBeGreaterThanOrEqual(0);
  expect(top!.x + top!.width).toBeLessThanOrEqual(500);
});
