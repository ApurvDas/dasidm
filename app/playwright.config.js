import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  workers: 3,
  use: {
    baseURL: 'http://127.0.0.1:5187',
    channel: process.env.DASIDM_BROWSER || 'msedge',
    viewport: { width: 1280, height: 820 },
    reducedMotion: 'reduce',
    actionTimeout: 6000,
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5187 --strictPort',
    url: 'http://127.0.0.1:5187',
    reuseExistingServer: !process.env.CI,
  },
});
