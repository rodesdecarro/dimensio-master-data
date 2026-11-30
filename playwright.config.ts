import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests (npm run e2e). They start their own dev server on port 5174, so a running `npm run dev` (5173) is not
 * disturbed, and each test gets a fresh browser profile: empty localStorage, so the app starts from the demo data.
 * Uses the installed Google Chrome (no browser download); elsewhere run `npx playwright install chromium` and
 * drop `channel`.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts', // not *.test.ts / *.spec.ts, which Vitest would pick up
  fullyParallel: true,
  reporter: [['list']],
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }],
  webServer: {
    // --bypass-lock: Vite otherwise refuses a second dev server while `npm run dev` is running
    command: 'npx vite --port 5174 --strictPort --bypass-lock',
    url: 'http://localhost:5174',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
