import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // ubuntu-latest has 4 vCPUs. A serial run left most of them idle and made E2E
  // ~75% of every verify run; 4 workers cut the suite from ~3.6 to ~1.5 min
  // with no new flakes (#477). `retries` stays as the backstop.
  workers: process.env.CI ? 4 : undefined,
  reporter: [['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:8080',
    trace: 'on-first-retry',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],

  // In CI (and the pre-push hook, which sets CI=true) `npm run verify` has
  // already built _site/, so serve that output as-is rather than rebuilding it
  // twice more and starting a CSS watcher. Running E2E with CI set therefore
  // needs a fresh `npm run build` first. Locally, `npm run dev` keeps watch
  // and reload.
  webServer: {
    command: process.env.CI ? 'npm run serve:site' : 'npm run dev',
    url: 'http://localhost:8080',
    reuseExistingServer: !process.env.CI,
  },
});
