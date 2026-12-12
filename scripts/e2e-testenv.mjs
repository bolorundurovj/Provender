import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

// Runs the E2E tests that need the seeded Grocy test environment (npm run testenv:reset),
// reached through the dev-server proxy, on the host browser. One worker: the tests share one Grocy.
const require = createRequire(import.meta.url);
const cli = require.resolve('@playwright/test/cli');
const result = spawnSync(
  process.execPath,
  [
    cli,
    'test',
    '--grep',
    '@testenv',
    '--workers',
    '1',
    '--project',
    'desktop-light',
    '--project',
    'mobile-dark',
  ],
  { stdio: 'inherit', env: { ...process.env, E2E_TESTENV: '1' } },
);
process.exitCode = result.status ?? 1;
