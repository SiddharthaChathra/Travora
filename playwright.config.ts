import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 3100);
const baseURL = process.env.BASE_URL ?? `http://localhost:${PORT}`;

/**
 * Browser tests for the real UI against the dev server and real database.
 * Run: npm run test:ui   (starts `next dev` if nothing is listening on the port)
 * Afterwards: node tests/e2e/cleanup.mjs   (removes smoke_* test accounts)
 */
export default defineConfig({
  testDir: 'tests/ui',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `${baseURL}/api/auth/saved-accounts`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
