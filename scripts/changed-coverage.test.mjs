import { describe, expect, it } from 'vitest';
import { changedCoverage, parseAddedLines, parseLcov } from './changed-coverage.mjs';

const root = process.cwd();

const lcov = [
  'SF:src/app/stock.ts',
  'DA:1,1',
  'DA:2,0',
  'DA:3,4',
  'end_of_record',
  'SF:src/app/other.ts',
  'DA:10,0',
  'end_of_record',
].join('\n');

const diff = [
  'diff --git a/src/app/stock.ts b/src/app/stock.ts',
  '--- a/src/app/stock.ts',
  '+++ b/src/app/stock.ts',
  '@@ -0,0 +1,3 @@',
  '+a',
  '+b',
  '+c',
  'diff --git a/src/app/types.ts b/src/app/types.ts',
  '+++ b/src/app/types.ts',
  '@@ -4 +5 @@',
  '+type only',
].join('\n');

describe('changed-line coverage', () => {
  it('reads executable lines and hit counts per file', () => {
    const files = parseLcov(lcov, root);
    expect(files.get('src/app/stock.ts')?.get(2)).toBe(0);
    expect(files.get('src/app/other.ts')?.size).toBe(1);
  });

  it('collects added line numbers from a zero-context diff', () => {
    const added = parseAddedLines(diff);
    expect([...(added.get('src/app/stock.ts') ?? [])]).toEqual([1, 2, 3]);
    expect([...(added.get('src/app/types.ts') ?? [])]).toEqual([5]);
  });

  it('counts only changed executable lines and lists the uncovered ones', () => {
    const result = changedCoverage(parseLcov(lcov, root), parseAddedLines(diff));
    expect(result.executable).toBe(3);
    expect(result.covered).toBe(2);
    expect(result.uncovered).toEqual(['src/app/stock.ts:2']);
    expect(result.percent).toBeCloseTo(66.67, 1);
  });

  it('treats a change with no executable lines as fully covered', () => {
    const result = changedCoverage(new Map(), parseAddedLines(diff));
    expect(result.percent).toBe(100);
  });
});
