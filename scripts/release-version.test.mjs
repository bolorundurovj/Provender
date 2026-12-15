import { expect, it } from 'vitest';
import { releaseVersion } from './release-version.mjs';

it('keeps Android upgrades ordered through prereleases and rollover', () => {
  const versions = [
    '0.0.99',
    '0.1.0-alpha.0',
    '0.1.0-alpha.99',
    '0.1.0-beta.0',
    '0.1.0-beta.99',
    '0.1.0-rc.0',
    '0.1.0-rc.99',
    '0.1.0',
    '0.1.1-alpha.0',
    '0.99.99',
    '1.0.0',
  ];
  const codes = versions.map((v) => releaseVersion(v).code);
  expect(codes.every((code, i) => i === 0 || codes[i - 1] < code)).toBe(true);
  expect(releaseVersion('0.1.0', 'v0.1.0')).toEqual({
    version: '0.1.0',
    code: 100301,
    stable: true,
  });
  expect(releaseVersion('0.1.0-rc.1').stable).toBe(false);
});
it('rejects mismatched tags and ambiguous version codes', () => {
  expect(() => releaseVersion('0.1.0', 'v0.1.1')).toThrow();
  for (const version of ['1.0', '0.01.0', '1.0.100', '1.0.0-beta.100', '1.0.0-dev'])
    expect(() => releaseVersion(version)).toThrow();
});
