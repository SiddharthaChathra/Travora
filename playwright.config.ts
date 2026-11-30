import fs from 'fs';
import path from 'path';
import { defineConfig, devices } from '@playwright/test';

// OneDrive (Files On-Demand) turns synced files into reparse points, which Node reports as
// symbolic links. Playwright only collects entries that are plain files, so synced test files
// would silently drop out of the suite. Treat a "link" that points at a regular file as a file.
if (process.platform === 'win32' && !(fs.Dirent.prototype as { __tvPatched?: boolean }).__tvPatched) {
  const isFile = fs.Dirent.prototype.isFile;
  (fs.Dirent.prototype as { __tvPatched?: boolean }).__tvPatched = true;
  fs.Dirent.prototype.isFile = function (this: fs.Dirent) {
    if (isFile.call(this)) return true;
    if (!this.isSymbolicLink()) return false;
    try {
      return fs.statSync(path.join(this.parentPath, this.name)).isFile();
    } catch {
      return false;
    }
  };
}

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
