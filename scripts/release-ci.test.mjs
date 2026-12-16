import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

it('checks the signed APK certificate with both Build Tools 36 and 37', () => {
  const bash =
    process.platform === 'win32'
      ? resolve(
          execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(),
          '../../../bin/bash.exe',
        )
      : 'bash';
  const workflow = read('.github/workflows/release.yml');
  const start = workflow.indexOf('fingerprint=$(awk');
  const end = workflow.indexOf(' > certificate-sha256.txt', start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const script = workflow
    .slice(start, end)
    .replaceAll('verification.txt', '"$report"')
    .replaceAll('\r', '');
  const digest = 'ab'.repeat(32);
  const run = (lines, count = 1) => {
    const result = spawnSync(
      bash,
      ['-ec', 'report=$(mktemp)\ntrap \'rm -f "$report"\' EXIT\ncat > "$report"\n' + script],
      {
        env: { ...process.env, EXPECTED: digest.toUpperCase() },
        input: 'Number of signers: ' + count + '\n' + lines + '\n',
        encoding: 'utf8',
      },
    );
    if (result.error) throw result.error;
    return [result.status, result.stdout.trim()];
  };
  const current = 'V3.0 Signer: certificate SHA-256 digest: ' + digest;
  expect(run('Signer #1 certificate SHA-256 digest: ' + digest)).toEqual([0, digest]);
  expect(run(current)).toEqual([0, digest]);
  expect(run(current.replace('certificate', 'public key'))[0]).toBe(1);
  expect(run(current.replace(digest, 'cd'.repeat(32)))[0]).toBe(1);
  expect(run(current, 2)[0]).toBe(1);
  expect(run(current + '\n' + current)[0]).toBe(1);
});

it('limits historical Gitleaks exceptions to individual test fixture findings', () => {
  for (const line of read('.gitleaksignore').split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    expect(line).toMatch(/^[a-f0-9]{40}:src\/app\/[\w./-]+\.spec\.ts:generic-api-key:[1-9]\d*$/);
  }
  expect(read('.github/workflows/release.yml')).toContain("':(exclude).gitleaksignore'");
});

it('allows every Docker COPY script into the restricted build context', () => {
  const rules = read('.dockerignore').split(/\r?\n/);
  expect(rules[0]).toBe('**');
  const scripts = read('Dockerfile').match(/scripts\/[\w-]+\.mjs/g);
  expect(scripts).toContain('scripts/write-version.mjs');
  for (const script of scripts) {
    expect(existsSync(new URL('../' + script, import.meta.url))).toBe(true);
    expect(rules).toContain('!' + script);
  }
});

it('runs one complete browser suite per master push and keeps the release gates', () => {
  const ci = read('.github/workflows/ci.yml');
  const release = read('.github/workflows/release.yml');
  expect(ci).not.toMatch(/^ {2}push:/m);
  expect(ci).toContain('workflow_call:');
  expect(ci).toContain('pull_request:');
  expect(ci.match(/run: npx playwright test .*/g)).toEqual([
    'run: npx playwright test --workers="$(nproc)" --trace=on-first-retry',
  ]);
  expect(release).toContain('branches: [master]');
  expect(release).toMatch(/checks:\s*#[^\n]+\s*uses: .\/\.github\/workflows\/ci.yml/);
  expect(release).toContain('needs: [release-please, version, checks, apk, image]');
  expect(release).toContain('environment: release');
  expect(release).toContain('test "$APPROVED_TAG" = "v$VERSION"');
});
