// Baselines are rendered in Linux Chromium (CI / scripts/check-browser.mjs). Host browsers
// are diagnostic only; do not treat local @visual pixel diffs as product regressions.
export default function globalSetup(): void {
  if (process.platform === 'win32' && !process.env['CI']) {
    console.error(
      '[provender] @visual baselines are Linux Chromium. Local screenshots are diagnostic; ' +
        'run npm run check:all (Docker) or CI for the visual gate.',
    );
  }
}
