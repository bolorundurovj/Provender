import { expect, it } from 'vitest';
import { versionManifest } from './write-version.mjs';

it('writes the package version served to open web tabs', () => {
  expect(versionManifest('1.2.3')).toEqual({ version: '1.2.3' });
  expect(() => versionManifest('1.2')).toThrow();
});
