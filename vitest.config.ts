import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { playwright } from '@vitest/browser-playwright';
import type { Download } from 'playwright';
import { configDefaults, defineConfig } from 'vitest/config';
import type { BrowserCommand } from 'vitest/node';

const browserTests = '**/*.browser.test.{ts,tsx}';

// The examples of the README import the package by its name; tests give them the sources.
const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const packageAlias = [
  { find: /^blaster-react$/, replacement: source('src/react/index.ts') },
  { find: /^blaster-react\/core$/, replacement: source('src/core/public.ts') },
  { find: /^blaster-react\/styles\.css$/, replacement: source('src/react/styles/blaster.css') },
];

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
        resolve: { alias: packageAlias },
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
