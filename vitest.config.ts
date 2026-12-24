import { readFile } from 'node:fs/promises';
import { playwright } from '@vitest/browser-playwright';
import type { Download } from 'playwright';
import { configDefaults, defineConfig } from 'vitest/config';
import type { BrowserCommand } from 'vitest/node';

const browserTests = '**/*.browser.test.{ts,tsx}';

// Downloads are only visible to Playwright, so browser tests reach them through these commands.
let download: Promise<Download>;
const watchForDownload: BrowserCommand<[]> = ({ page }) => {
  download = page.waitForEvent('download', { timeout: 5000 });
  // Reported by takeDownload; without this an early timeout is an unhandled rejection.
  download.catch(() => {});
};
const takeDownload: BrowserCommand<[]> = async () => {
  const file = await download;
  return { name: file.suggestedFilename(), bytes: [...(await readFile(await file.path()))] };
};

// The colour scheme is a setting of the browser, which only Playwright can change.
const emulateColorScheme: BrowserCommand<[scheme: 'light' | 'dark' | null]> = async (
  { page },
  scheme,
) => {
  await page.emulateMedia({ colorScheme: scheme });
};

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'core',
          environment: 'node',
          include: ['src/core/**/*.test.ts'],
          exclude: [...configDefaults.exclude, browserTests],
        },
      },
      {
        test: {
          name: 'react',
          environment: 'jsdom',
          include: ['src/react/**/*.test.{ts,tsx}'],
          exclude: [...configDefaults.exclude, browserTests],
          setupFiles: ['src/react/test-setup.ts'],
        },
      },
      {
        test: {
          name: 'browser',
          include: [browserTests],
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            commands: { watchForDownload, takeDownload, emulateColorScheme },
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
