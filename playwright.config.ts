import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env['E2E_PORT'] ?? '4300');
const baseURL = process.env['E2E_BASE_URL'] ?? `http://localhost:${String(port)}`;

const viewports = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 1024, height: 768 },
  mobile: { width: 412, height: 915 },
} as const;

const projects = Object.entries(viewports).flatMap(([name, viewport]) =>
  (['light', 'dark'] as const).map((colorScheme) => ({
    name: `${name}-${colorScheme}`,
    use: {
      ...devices['Desktop Chrome'],
      viewport,
      colorScheme,
      isMobile: name === 'mobile',
      hasTouch: name !== 'desktop',
    },
  })),
);

export default defineConfig({
  testDir: './e2e/specs',
  globalSetup: './e2e/support/global-setup.ts',
  ...(process.env['E2E_TESTENV'] === '1' ? {} : { grepInvert: /@testenv/ }),
  outputDir: './test-results',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}{ext}',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI']
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  expect: {
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.001 },
  },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'reduce',
    timezoneId: 'Europe/London',
    locale: 'en-GB',
  },
  projects,
  ...(process.env['E2E_BASE_URL']
    ? {}
    : {
        webServer: {
          // Build once without HMR or source maps. Development mode keeps Android preview and dev galleries.
          command:
            process.env['E2E_STATIC'] === '1' && process.env['E2E_TESTENV'] !== '1'
              ? `node scripts/write-version.mjs && npx ng build --configuration development --source-map=false --output-path=dist/e2e && npx --no-install vite preview --outDir dist/e2e/browser --port ${String(port)} --strictPort`
              : `node scripts/write-version.mjs && npx ng serve --port ${String(port)}`,
          url: baseURL,
          reuseExistingServer: !process.env['CI'],
          timeout: 180_000,
        },
      }),
});
