import { defineConfig, devices } from '@playwright/test';

// BASE_URL=https://www.sahiljoshi.org/transtech-website runs the suite against the live preview.
const BASE = (process.env.BASE_URL || 'http://localhost:4321/transtech-website').replace(/\/$/, '');

export default defineConfig({
  testDir: 'tests',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 6,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['json', { outputFile: 'reports/playwright.json' }]],
  use: { baseURL: BASE + '/', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'node tools/pages-server.mjs dist', url: BASE + '/', reuseExistingServer: true, timeout: 30_000 },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1440, height: 900 } } },
    { name: 'chrome-mobile', use: { ...devices['Pixel 7'], channel: 'chrome' }, grep: /@all|@mobile/ },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } }, grep: /@all/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } }, grep: /@all/ },
    { name: 'iphone', use: { ...devices['iPhone 15'] }, grep: /@all|@mobile/ },
  ],
});
