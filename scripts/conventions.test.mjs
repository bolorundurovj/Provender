import lint from '@commitlint/lint';
import load from '@commitlint/load';
import { beforeAll, describe, expect, it } from 'vitest';
import { isValidBranchName } from './branch-name.mjs';

describe('branch names', () => {
  it.each([
    'feat/PROVE-12-stock-filters',
    'fix/PROVE-142-duplicate-booking',
    'master',
    'dependabot/npm_and_yarn/vitest-5.1.3',
  ])('accepts %s', (name) => {
    expect(isValidBranchName(name)).toBe(true);
  });

  it.each([
    'feature/x',
    'feat/stock-filters',
    'feat/PRV-12-stock',
    'feat/PROVE-12',
    'feat/PROVE-12-Stock',
    'main',
  ])('rejects %s', (name) => {
    expect(isValidBranchName(name)).toBe(false);
  });
});

describe('commit messages', () => {
  let config;

  beforeAll(async () => {
    config = await load({}, { file: 'commitlint.config.mjs', cwd: process.cwd() });
  });

  const check = (message) =>
    lint(message, config.rules, {
      plugins: config.plugins,
      parserOpts: config.parserPreset?.parserOpts,
      ignores: config.ignores,
    });

  it.each([
    'chore(repo): PROVE-3 initialise Angular workspace',
    'feat(stock): PROVE-101 add contextual product group creation',
    'fix(scanner): PROVE-142 prevent duplicate stock bookings\n\nRefs: PROVE-142',
    'test(e2e): PROVE-8 add smoke tests',
    'fix(a11y): PROVE-65 label the scan button',
    'feat(stock): PROVE-3 PROVE-5 shared change',
    'build(deps-dev): bump vitest from 5.1.2 to 5.1.3',
    'ci(deps): bump actions/checkout from 5 to 6',
  ])('accepts "%s"', async (message) => {
    expect((await check(message)).valid).toBe(true);
  });

  it.each([
    'updates',
    'feat: add x',
    'feat(stock): add x',
    'feat(stock): PROVE add x',
    'feature(stock): PROVE-1 add x',
    'feat(Stock): PROVE-1 add x',
    `feat(stock): PROVE-1 ${'x'.repeat(100)}`,
  ])('rejects "%s"', async (message) => {
    expect((await check(message)).valid).toBe(false);
  });
});
