import lint from '@commitlint/lint';
import load from '@commitlint/load';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { isValidBranchName } from './branch-name.mjs';

describe('branch names', () => {
  it.each([
    'feat/stock-filters-PROVE-12',
    'fix/duplicate-booking-PROVE-142',
    'test/e2e-smoke-PROVE-8',
    'fix/crash-on-launch-NO-PROVE',
    'master',
    'release-please--branches--master--components--provender',
    'dependabot/npm_and_yarn/vitest-5.1.3',
  ])('accepts %s', (name) => {
    expect(isValidBranchName(name)).toBe(true);
  });

  it.each([
    'feature/x',
    'feat/stock-filters',
    'feat/PROVE-12-stock-filters',
    'feat/stock-PRV-12',
    'feat/PROVE-12',
    'feat/Stock-PROVE-12',
    'feat/stock-prove-12',
    'feat/new-thing-NO-PROVE',
    'fix/NO-PROVE',
    'main',
    'release-please--branches--master-extra',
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
    'chore(repo): initialise Angular workspace\n\nRefs: PROVE-3',
    'feat(stock): add contextual product group creation\n\nRefs: PROVE-101',
    'fix(scanner): prevent duplicate stock bookings\n\nKeep the pending booking while the request is in flight.\n\nRefs: PROVE-142',
    'test(e2e): add smoke tests\n\nRefs: PROVE-8',
    'fix(a11y): label the scan button\n\nRefs: PROVE-65',
    'feat(stock): shared change\n\nRefs: PROVE-3, PROVE-5',
    'fix(app): stop crash on launch\n\nRefs: NO-PROVE',
    'fix(stock): IMPROVE rounding of amounts\n\nRefs: PROVE-40',
    'build(deps-dev): bump vitest from 5.1.2 to 5.1.3',
    'ci(deps): bump actions/checkout from 5 to 6',
    'build(deps): Bump gradle-wrapper from 9.9.3 to 9.9.4 in /android\n\nSigned-off-by: dependabot[bot] <support@github.com>',
  ])('accepts "%s"', async (message) => {
    expect((await check(message)).valid).toBe(true);
  });

  it('allows only the Release Please version title on its own branch without a task footer', async () => {
    try {
      vi.stubEnv('GITHUB_HEAD_REF', 'release-please--branches--master--components--provender');
      expect((await check('chore(release): release 0.1.0')).valid).toBe(true);
      expect((await check('chore(release): release something')).valid).toBe(false);
      vi.stubEnv('GITHUB_HEAD_REF', 'feat/example-PROVE-1');
      expect((await check('chore(release): release 0.1.0')).valid).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([
    'updates',
    'feat: add x\n\nRefs: PROVE-1',
    'feat(stock): add x',
    'feat(stock): add x\n\nRefs: PROVE',
    'feat(stock): add x\n\nRefs: PROVE-1 PROVE-2',
    'feat(stock): PROVE-1 add x\n\nRefs: PROVE-1',
    'feat(stock): add x\n\nRefs: NO-PROVE',
    'fix(app): NO-PROVE stop crash\n\nRefs: NO-PROVE',
    'fix(app): stop crash\n\nRefs: NO-PROVE, PROVE-1',
    'feature(stock): add x\n\nRefs: PROVE-1',
    'feat(Stock): add x\n\nRefs: PROVE-1',
    `feat(stock): ${'x'.repeat(100)}\n\nRefs: PROVE-1`,
  ])('rejects "%s"', async (message) => {
    expect((await check(message)).valid).toBe(false);
  });
});
