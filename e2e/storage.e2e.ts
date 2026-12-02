import { expect, test, type Page } from '@playwright/test';
import { signInAs } from './helpers';

/**
 * Imports a file bigger than localStorage holds (~5 M characters): one dimension with 20,000 records (~7 M characters).
 * The file is built in the page and handed to the Import JSON file input.
 */
async function importBigFile(page: Page) {
  await page.evaluate(() => {
    const at = '2026-01-01T00:00:00.000Z';
    const attr = (id: string, key: string, order: number, isKey: boolean) => ({
      id,
      key,
      label: key,
      dataType: 'string',
      required: isKey,
      unique: false,
      isKey,
      constraints: {},
      order,
    });
    const data = {
      dimensions: [
        {
          id: 'dim_bulk',
          key: 'Bulk',
          label: 'Bulk',
          description: '',
          displayTemplate: '{Code}',
          attributes: [attr('att_code', 'Code', 1, true), attr('att_text', 'Text', 2, false)],
        },
      ],
      records: Array.from({ length: 20_000 }, (_, i) => ({
        id: `rec_bulk_${i}`,
        dimensionId: 'dim_bulk',
        values: { att_code: `B${i}`, att_text: 'x'.repeat(250) },
        createdAt: at,
        updatedAt: at,
      })),
    };
    const files = new DataTransfer();
    files.items.add(new File([JSON.stringify(data)], 'big.json', { type: 'application/json' }));
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

test('data bigger than localStorage: refused there, kept by IndexedDB', async ({ page }) => {
  await signInAs(page, 'admin');
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.accept(); // "Replace all current data …?", and the failure message if any
  });
  await page.goto('/data/dim_entity');
  await expect(page.getByText('100 record(s)')).toBeVisible();
  await importBigFile(page);

  if (test.info().project.name === 'localStorage') {
    // too big: the user is told, and nothing changes
    await expect.poll(() => dialogs.find((m) => m.startsWith('Import failed')), { timeout: 15_000 }).toBeTruthy();
    await page.reload();
    await expect(page.getByText('100 record(s)')).toBeVisible(); // still the demo
    return;
  }

  const bulk = page.locator('.sidebar').getByRole('link', { name: /Bulk/ });
  await expect(bulk).toBeVisible({ timeout: 15_000 });
  await bulk.click();
  await expect(page.getByText('20000 record(s)')).toBeVisible();
  await page.reload(); // stored, not just in memory
  await expect(page.getByText('20000 record(s)')).toBeVisible();
  expect(dialogs.some((m) => m.startsWith('Import failed'))).toBe(false);
});
