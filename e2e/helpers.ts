import { expect, type Page } from '@playwright/test';

/** The users every installation starts with (domain/users.ts DEFAULT_USERS). */
export const USERS = {
  admin: { id: 'default', name: 'Default user' },
  editor: { id: 'demo_editor', name: 'Data editor' },
  viewer: { id: 'demo_viewer', name: 'Read-only user' },
} as const;

/**
 * Starts the test signed in as this user (there is no login: the app reads the user from localStorage).
 * Set once per tab, so switching user later in the test still works.
 */
export async function signInAs(page: Page, user: keyof typeof USERS) {
  await page.addInitScript((id) => {
    if (sessionStorage.getItem('e2e-signed-in')) return;
    sessionStorage.setItem('e2e-signed-in', '1');
    localStorage.setItem('masterdata.session.v1', id);
  }, USERS[user].id);
}

/** The visible header tabs. */
export const tabs = (page: Page) => page.locator('.topbar-tabs a');

/** The grid row whose text contains `text`. */
export const row = (page: Page, text: string) => page.locator('.grid tbody tr', { hasText: text });

/** Accepts the next confirm() dialog (deletes, resets). */
export function acceptNextDialog(page: Page) {
  page.once('dialog', (d) => void d.accept());
}

/** Opens a record from the grid and waits for its dialog. */
export async function openRecord(page: Page, text: string) {
  await row(page, text).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  return page.getByRole('dialog');
}
