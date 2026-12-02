import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests (npm run e2e). Every test runs once per storage option (see src/data/backends.ts), each against its
 * own dev server: port 5174 with localStorage, 5175 with IndexedDB (VITE_STORAGE set here wins over .env). A running
 * `npm run dev` (5173) is not disturbed. Each test gets a fresh browser profile: empty storage, so the app starts from
 * the demo data. Uses the installed Google Chrome (no browser download); elsewhere run
 * `npx playwright install chromium` and drop `channel`.
 */
const STORAGES = [
  { name: 'localStorage', port: 5174 },
  { name: 'indexedDB', port: 5175 },
];

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts', // not *.test.ts / *.spec.ts, which Vitest would pick up
  fullyParallel: true,
  reporter: [['list']],
  timeout: 30_000,
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // the project name is the storage option: tests that depend on it read testInfo.project.name
  projects: STORAGES.map(({ name, port }) => ({
    name,
    use: { ...devices['Desktop Chrome'], channel: 'chrome', baseURL: `http://localhost:${port}` },
  })),
  webServer: STORAGES.map(({ name, port }) => ({
    // --bypass-lock: Vite otherwise refuses a second dev server while `npm run dev` is running
    command: `npx vite --port ${port} --strictPort --bypass-lock`,
    env: { VITE_STORAGE: name },
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 60_000,
  })),
});
