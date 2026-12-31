import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60000,
  workers: 1,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:3107',
    channel: 'msedge',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node dist/server/apps/server/src/index.js',
      url: 'http://127.0.0.1:3107/healthz',
      reuseExistingServer: false,
      timeout: 30000,
      env: {
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: '3107',
        PUBLIC_BASE_URL: 'http://127.0.0.1:3107',
        DATA_DIR: `./data/e2e-${Date.now()}`,
        YOUTUBE_PROVIDER: 'mock',
      },
    },
    {
      command: 'node dist/server/apps/server/src/index.js',
      url: 'http://127.0.0.1:3111/healthz',
      reuseExistingServer: false,
      timeout: 30000,
      env: {
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: '3111',
        PUBLIC_BASE_URL: 'http://127.0.0.1:3111',
        DATA_DIR: `./data/public-e2e-${Date.now()}`,
        YOUTUBE_PROVIDER: 'mock',
        ACCESS_MODE: 'public',
      },
    },
  ],
});
