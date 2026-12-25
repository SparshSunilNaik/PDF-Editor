import { defineConfig, devices } from '@playwright/test';
/** Set SITE to run the same tests against a published copy, for example SITE=https://example.org/PDF-Editor/ */
const site = process.env.SITE;
export default defineConfig({
  testDir: 'tests/e2e', fullyParallel: true, workers: process.env.PW_WORKERS ? +process.env.PW_WORKERS : 4, timeout: 25_000, expect: { timeout: 6_000 }, reporter: [['list']], retries: 0,
  use: { baseURL: site ?? 'http://localhost:4173/PDF-Editor/', acceptDownloads: true, actionTimeout: 5_000, trace: 'off' },
  webServer: site ? undefined : { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/PDF-Editor/', reuseExistingServer: true },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /mobile/ },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } }, testMatch: /sign|convert/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } }, testMatch: /sign|convert/ },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /mobile/ },
    { name: 'iphone', use: { ...devices['iPhone 14'] }, testMatch: /mobile/ },
  ],
});
