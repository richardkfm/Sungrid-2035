import { defineConfig } from '@playwright/test';

// The art scene is heavy for a machine without a graphics card, so tests run one at a time with generous limits.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1000, height: 600 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: [
    {
      command: 'npm run build && npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
    },
    // Introduces the two browsers of the online test, so it does not depend on the public service.
    { command: 'npx peerjs --host 127.0.0.1 --port 9417', url: 'http://127.0.0.1:9417', reuseExistingServer: !process.env.CI },
  ],
});
