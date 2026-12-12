import { expect, it } from 'vitest';
import { checkLicenses } from './check-licenses.mjs';

it('counts declared licences, including compound expressions, and reports unresolved packages', () => {
  const { licenses, missing } = checkLicenses({
    '': {},
    'node_modules/workspace': { link: true },
    'node_modules/a': { license: 'MIT' },
    'node_modules/b': { license: 'MIT' },
    'node_modules/c': { license: '(MIT OR Apache-2.0)' },
    'node_modules/d': {},
    'node_modules/e': { license: 'NOASSERTION' },
  });
  expect([...licenses]).toEqual([
    ['MIT', 2],
    ['(MIT OR Apache-2.0)', 1],
  ]);
  expect(missing).toEqual(['node_modules/d', 'node_modules/e']);
});
