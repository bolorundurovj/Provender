import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { releaseNotes } from './changelog.mjs';

it('groups release commits and reads task keys from Git trailers in the requested range', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'provender-changelog-'));
  const git = (...args) => execFileSync('git', args, { cwd });
  const commit = (...args) =>
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      '-c',
      'commit.gpgSign=false',
      'commit',
      '--allow-empty',
      ...args,
    );
  try {
    git('init', '--quiet');
    commit('-m', 'chore(repo): initialise');
    git('tag', 'v0.1.0');
    commit('-m', 'fix(app): restore launch', '-m', 'Refs: NO-PROVE');
    commit('-m', 'ci(deps): bump action');
    commit(
      '-m',
      'fix(api)!: update contract',
      '-m',
      'Mentions PROVE-99 in prose.',
      '-m',
      'Refs: PROVE-3, PROVE-5',
    );
    expect(releaseNotes('v0.1.0..HEAD', cwd)).toBe(
      '## fix\n\n- api: update contract (breaking) (PROVE-3, PROVE-5)\n- app: restore launch (NO-PROVE)\n\n## ci\n\n- deps: bump action',
    );
    expect(releaseNotes('HEAD..HEAD', cwd)).toBe('');
    expect(() => releaseNotes('missing-tag..HEAD', cwd)).toThrow();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
