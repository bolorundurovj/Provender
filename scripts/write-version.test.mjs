import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { versionManifest, writeVersionFile } from './write-version.mjs';

it('writes the package version served to open web tabs', () => {
  expect(versionManifest('1.2.3')).toEqual({ version: '1.2.3' });
  expect(() => versionManifest('1.2')).toThrow();
});

it('writes the manifest once and leaves an up-to-date file alone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'version-'));
  try {
    const target = join(dir, 'version.json');
    expect(writeVersionFile(target, '1.2.3')).toBe(true);
    expect(readFileSync(target, 'utf8')).toBe('{ "version": "1.2.3" }\n');
    expect(writeVersionFile(target, '1.2.3')).toBe(false);
    expect(writeVersionFile(target, '1.2.4')).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
