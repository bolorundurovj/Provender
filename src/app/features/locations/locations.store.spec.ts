import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { StockStore } from '../../core/stock/stock.store';
import { LocationsStore } from './locations.store';
import { NO_FILTERS } from '../../core/stock/stock-selectors';

describe('LocationsStore', () => {
  const fridge = { id: 2, name: 'Fridge', isFreezer: false };
  function setup() {
    const stock = {
      places: signal([fridge]),
      error: signal(false),
      refresh: async () => Promise.resolve(),
      rows: () =>
        ['expired', 'dueSoon', 'belowMin', 'overdue'].map((status, i) => ({
          status,
          item: { productId: i },
        })),
      productsAt: async (): Promise<Set<number> | null> => Promise.resolve(new Set([0, 1, 2, 3])),
      filters: signal(NO_FILTERS),
    };
    TestBed.configureTestingModule({
      providers: [LocationsStore, { provide: StockStore, useValue: stock }],
    });
    return { stock, store: TestBed.inject(LocationsStore) };
  }
  it('counts date warnings only and clears prior filters on selection', async () => {
    const { stock, store } = setup();
    await store.load();
    expect(store.cards()[0]?.warning).toBe(3);
    stock.filters.set({ ...NO_FILTERS, status: 'expired', text: 'bread' });
    const ids = new Set([1, 2]);
    store.select(2, ids);
    expect(stock.filters()).toEqual({ ...NO_FILTERS, locationId: 2, productIdsAtLocation: ids });
  });
  it('keeps missing data distinct from an empty location and recovers', async () => {
    const { stock, store } = setup();
    stock.error.set(true);
    await store.load();
    expect(store.failed()).toBe(true);
    stock.error.set(false);
    stock.productsAt = () => Promise.resolve(null);
    await store.load();
    expect(store.cards()[0]?.ids).toBeNull();
    stock.productsAt = () => Promise.resolve(new Set<number>());
    await store.load();
    expect(store.cards()[0]?.ids?.size).toBe(0);
    expect(store.failed()).toBe(false);
  });
});
