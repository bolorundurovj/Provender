import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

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
