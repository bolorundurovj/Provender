import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { writeVersionFile } from './write-version.mjs';

writeVersionFile();
// The approved screenshots are generated with Linux Chromium and its system fonts.
const require = createRequire(import.meta.url);
const version = require('@playwright/test/package.json').version;
let command = process.execPath;
let args = [require.resolve('@playwright/test/cli'), 'test'];
if (process.platform === 'win32') {
  command = 'docker';
  args = ['run', '--rm', '--init', '--shm-size=1g', '-w', '/work'];
  const inputs = [
    'src',
    'public',
    'scripts',
    'e2e',
    'package.json',
    'package-lock.json',
    'angular.json',
    'proxy.conf.json',
    'test/fixtures',
    'tsconfig.json',
    'tsconfig.app.json',
    'playwright.config.ts',
  ];
  for (const input of inputs) args.push('-v', `${resolve(input)}:/work/${input}:ro`);
  for (const output of ['playwright-report', 'test-results']) {
    mkdirSync(output, { recursive: true });
    args.push('-v', `${resolve(output)}:/work/${output}`);
  }
  args.push(
    `mcr.microsoft.com/playwright:v${version}-noble`,
    'sh',
    '-ec',
    'npm ci --ignore-scripts --engine-strict=false --no-audit --no-fund && npx playwright test',
  );
}
const result = spawnSync(command, args, { stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
