import { describe, expect, it } from 'vitest';
import { assertTestEnvironment, isoDate, seedPlan } from './testenv-seed.mjs';

describe('test environment seed', () => {
  it.each(['http://127.0.0.1:9283', 'http://localhost:9283', 'http://[::1]:9283'])(
    'allows the local test server %s',
    (url) => {
      expect(() => {
        assertTestEnvironment(url);
      }).not.toThrow();
    },
  );

  it.each(['https://grocy.home.lan', 'http://192.168.1.20:9283'])('refuses %s', (url) => {
    expect(() => {
      assertTestEnvironment(url);
    }).toThrow(/Refusing to seed/);
  });

  it('formats dates relative to today', () => {
    const today = new Date('2026-12-10T12:00:00Z');
    expect(isoDate(-2, today)).toBe('2026-12-08');
    expect(isoDate(2, today)).toBe('2026-12-12');
  });

  it('covers every stock state the dashboard shows', () => {
    const expectations = seedPlan().products.map((product) => product.expect);
    expect(expectations).toEqual(
      expect.arrayContaining([
        'expired',
        'overdue',
        'due soon',
        'below min. stock',
        'not in stock',
      ]),
    );
  });

  it('includes a freezer, known barcodes and an unknown barcode', () => {
    const plan = seedPlan();
    expect(plan.locations.some((location) => location.is_freezer === 1)).toBe(true);
    expect(plan.products.filter((product) => product.barcode)).toHaveLength(2);
    expect(plan.unknownBarcodes).toHaveLength(1);
  });
});
