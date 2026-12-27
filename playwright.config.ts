import { defineConfig } from '@playwright/test';
process.env.FLOORCERY_BRIDGE_CONFIG = '.floorcery/test-bridge.json';
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  timeout: process.env.CI ? 180000 : 60000,
  use: {
    baseURL: 'http://localhost:5274',
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
  },
  webServer: {
    command: 'npm run dev -- --host localhost --port 5274 --strictPort --bypass-lock',
    url: 'http://localhost:5274',
    reuseExistingServer: false,
    timeout: 30000,
  },
});
