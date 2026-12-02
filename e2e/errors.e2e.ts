import { expect, test } from '@playwright/test';

// These tests break the stored data or users on purpose, by editing localStorage directly: they test error handling,
// not storage, so they run with the localStorage option only.
const editsLocalStorage = () => test.skip(test.info().project.name !== 'localStorage', 'edits localStorage directly');
import { acceptNextDialog, openRecord, row, signInAs } from './helpers';

test('a change the repository refuses shows a notice instead of failing silently', async ({ page }) => {
  editsLocalStorage();
  await signInAs(page, 'editor');
  await page.goto('/data/dim_account');

  // the editor loses the right to edit while the page is open (the UI still shows the buttons)
  await page.evaluate(() => {
    const users = JSON.parse(localStorage.getItem('dimensio.users.v1') ?? 'null') ?? [
      { id: 'default', name: 'Default user', role: 'admin' },
      { id: 'demo_editor', name: 'Data editor', role: 'editor' },
      { id: 'demo_viewer', name: 'Read-only user', role: 'viewer' },
    ];
    const demoted = users.map((u: { id: string; role: string }) => (u.id === 'demo_editor' ? { ...u, role: 'viewer' } : u));
    localStorage.setItem('dimensio.users.v1', JSON.stringify(demoted));
  });

  const dialog = await openRecord(page, 'Net income');
  acceptNextDialog(page);
  await dialog.getByRole('button', { name: 'Delete' }).click();
  const notice = page.getByRole('alert');
  await expect(notice).toContainText("Data editor (Viewer) isn't allowed to do this.");
  await expect(row(page, 'Net income')).toBeVisible();

  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
});

test('a page that crashes shows an error screen, and the header keeps working', async ({ page }) => {
  editsLocalStorage();
  await signInAs(page, 'admin');
  await page.goto('/data/dim_account');
  // corrupt the stored configuration: Account loses its attributes list
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('dimensio.v1')!);
    data.dimensions.find((d: { id: string }) => d.id === 'dim_account').attributes = null;
    localStorage.setItem('dimensio.v1', JSON.stringify(data));
  });
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Something went wrong on this page' })).toBeVisible();
  await expect(page.locator('.crash-message')).toContainText('attributes');
  await expect(page.getByRole('link', { name: 'Back to Maintenance' })).toBeVisible();
  await page.getByRole('link', { name: 'Users' }).click(); // a page that doesn't touch the broken data
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
});
