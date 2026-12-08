import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Two kinds of tests: the pure parts in Node, and the studio used by its buttons and fields in a
// headless Chromium (`npx playwright install chromium` once), on a stand-in for Obsidian.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', environment: 'node', include: ['tests/unit/**/*.test.ts'] } },
      {
        test: {
          name: 'browser',
          include: ['tests/browser/**/*.browser.test.ts'],
          testTimeout: 120_000,
          browser: { enabled: true, headless: true, provider: playwright({ launchOptions: { channel: 'chromium' } }), instances: [{ browser: 'chromium' }] },
        },
      },
    ],
  },
});
