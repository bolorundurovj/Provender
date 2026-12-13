import { TestBed } from '@angular/core/testing';
import { PREFERENCE_STORE, type PreferenceStore } from '../../platform/storage/preference-store';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { STOCK_CACHE_KEY, StockCache } from './stock-cache';
import { type StockSnapshot } from './stock.store';

const SNAPSHOT: StockSnapshot = {
  items: [],
  volatile: null,
  groups: [[1, 'Dairy']],
  locations: [[2, 'Fridge']],
  units: [[4, { name: 'Pot', namePlural: 'Pots' }]],
  currency: 'EUR',
  dueSoonDays: 5,
  savedAt: '2026-12-12T17:42:00.000Z',
};

function setup(server: string | null = 'https://grocy.home.lan') {
  const map = new Map<string, string>();
  const store: PreferenceStore = {
    get: (key) => map.get(key) ?? null,
    set: (key, value) => map.set(key, value),
    remove: (key) => map.delete(key),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: PREFERENCE_STORE, useValue: store },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve(
              server === null
                ? null
                : { grocy: { baseUrl: server, apiKey: 'key' }, barcodeBuddy: null },
            ),
        },
      },
    ],
  });
  return { map, cache: TestBed.inject(StockCache) };
}

describe('StockCache', () => {
  it('keeps the last loaded stock for the server it came from', async () => {
    const { cache } = setup();
    expect(await cache.read()).toBeNull();
    await cache.write(SNAPSHOT);
    expect(await cache.read()).toEqual(SNAPSHOT);
  });

  it('ignores stock of another server, without a connection, or that is unreadable', async () => {
    const { map, cache } = setup();
    map.set(STOCK_CACHE_KEY, JSON.stringify({ server: 'https://other.lan', snapshot: SNAPSHOT }));
    expect(await cache.read()).toBeNull();
    for (const text of [
      '{',
      'null',
      JSON.stringify({ server: 'https://grocy.home.lan', snapshot: { ...SNAPSHOT, savedAt: 'x' } }),
      JSON.stringify({ server: 'https://grocy.home.lan', snapshot: null }),
      JSON.stringify({ server: 'https://grocy.home.lan', snapshot: { ...SNAPSHOT, items: 1 } }),
    ]) {
      map.set(STOCK_CACHE_KEY, text);
      expect(await cache.read()).toBeNull();
    }
    TestBed.resetTestingModule();
    const offline = setup(null);
    await offline.cache.write(SNAPSHOT);
    expect(offline.map.size).toBe(0);
    expect(await offline.cache.read()).toBeNull();
  });
});
