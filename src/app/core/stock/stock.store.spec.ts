import placeEntries from '../../../../test/fixtures/grocy/4.7.1/stock-locations-entries.json';
import { TestBed } from '@angular/core/testing';
import consumeFixture from '../../../../test/fixtures/grocy/4.7.1/booking-consume.json';
import configFixture from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import unitsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import volatileFixture from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import dueSoon from '../../../../test/fixtures/grocy/4.7.1/user-setting-due-soon-days.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { bookingCommand } from '../../api/grocy/bookings';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CLOCK } from '../clock/clock';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { TransactionCoordinator } from '../transactions/transaction-coordinator';
import { FOCUS_REFRESH_AFTER_MS, StockStore } from './stock.store';
import { STOCK_CACHE_KEY } from './stock-cache';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

const fullLoad = (): HttpOutcome[] => [
  recordedOutcome(dueSoon),
  recordedOutcome(stockFixture),
  recordedOutcome(volatileFixture),
  recordedOutcome(groupsFixture),
  recordedOutcome(locationsFixture),
  recordedOutcome(unitsFixture),
  recordedOutcome(configFixture),
];

const yoghurtWith = (amount: number): HttpOutcome =>
  json({ ...details.response.body, stock_amount: amount });

describe('StockStore', () => {
  let http: FakeHttpPort;
  let now: Date;
  let store: StockStore;

  beforeEach(() => {
    http = new FakeHttpPort();
    now = new Date(2026, 11, 12, 18, 42);
    TestBed.configureTestingModule({
      providers: [
        { provide: HTTP_PORT, useValue: http },
        { provide: CLOCK, useValue: () => now },
        {
          provide: CONNECTION_SOURCE,
          useValue: {
            current: () =>
              Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
          },
        },
      ],
    });
    store = TestBed.inject(StockStore);
  });

  it('deduplicates location entries and refreshes a selected place independently of product defaults', async () => {
    http.respond(recordedOutcome(placeEntries), ...fullLoad(), recordedOutcome(placeEntries));
    const ids = await store.productsAt(2);
    expect(ids).toEqual(new Set([1, 3, 4]));
    store.filters.set({
      locationId: 2,
      status: null,
      text: '',
      productIdsAtLocation: new Set([2]),
    });
    await store.refresh();
    expect(
      store
        .filteredRows()
        .map((row) => row.item.productId)
        .sort(),
    ).toEqual([1, 3, 4]);
    expect(store.places()?.find((place) => place.id === 3)?.isFreezer).toBe(true);
    http.respond(json(null));
    expect(await store.productsAt(2)).toBeNull();
  });
  it('loads stock, attention groups, groups and locations with the user due soon days', async () => {
    http.respond(...fullLoad());
    await store.refresh();
    expect(http.requests[0]?.url).toBe('/api/user/settings/stock_due_soon_days');
    expect(http.requests[2]?.url).toBe('/api/stock/volatile?due_soon_days=5');
    expect(store.items()).toHaveLength(5);
    expect(store.counts()).toEqual({ expired: 1, overdue: 1, dueSoon: 1, belowMin: 1 });
    expect(store.locations().get(2)).toBe('Fridge');
    expect(store.units().get(4)).toEqual({ name: 'Pot', namePlural: 'Pots' });
    expect(store.currency()).toBe('USD');
    expect(store.groupedRows().map((group) => group.name)).toEqual(['Bakery', 'Dairy', 'Frozen']);
    expect(store.lastUpdated()).toEqual(now);
    expect(store.loading()).toBe(false);
    expect(store.stale()).toBe(false);
  });

  it('applies filters and keeps filter counts for the chips', async () => {
    http.respond(...fullLoad());
    await store.refresh();
    store.filters.set({ text: '', status: 'expired', locationId: null });
    expect(store.filteredRows().map((row) => row.item.product.name)).toEqual(['Milk']);
    expect(store.filterCounts()).toEqual({ expired: 1, overdue: 1, dueSoon: 1, belowMin: 1 });
    store.filters.set({ text: '', status: null, locationId: 3 });
    expect(store.filterCounts()).toEqual({ expired: 0, overdue: 0, dueSoon: 0, belowMin: 0 });
  });

  it('shares one load between overlapping refreshes', async () => {
    http.respond(...fullLoad());
    await Promise.all([store.refresh(), store.refresh()]);
    expect(http.requests).toHaveLength(7);
  });

  it('keeps the last data and marks it stale when a refresh fails', async () => {
    http.respond(...fullLoad());
    await store.refresh();
    http.respond(
      recordedOutcome(dueSoon),
      { kind: 'network' },
      recordedOutcome(volatileFixture),
      json([]),
      json([]),
      json([]),
      json({}),
    );
    await store.refresh();
    expect(store.error()?.kind).toBe('Network');
    expect(store.items()).toHaveLength(5);
    expect(store.stale()).toBe(true);
  });

  it('reports a volatile failure and falls back to the known due soon days', async () => {
    http.respond(
      { kind: 'network' },
      recordedOutcome(stockFixture),
      { kind: 'timeout' },
      json([]),
      json([]),
      json([]),
      json({}),
    );
    await store.refresh();
    expect(store.error()?.kind).toBe('Timeout');
    expect(store.stale()).toBe(false);
    expect(store.lastUpdated()).toBeNull();
  });

  it('keeps going without group and location names', async () => {
    http.respond(
      recordedOutcome(dueSoon),
      recordedOutcome(stockFixture),
      recordedOutcome(volatileFixture),
      { kind: 'network' },
      { kind: 'network' },
      { kind: 'network' },
      { kind: 'network' },
    );
    await store.refresh();
    expect(store.items()).toHaveLength(5);
    expect(store.groupedRows().map((group) => group.name)).toEqual(['Other products']);
    await new Promise((resolve) => setTimeout(resolve));
    expect(localStorage.getItem(STOCK_CACHE_KEY)).toBeNull();
  });

  it('updates the booked product and counts after a coordinator booking without a full reload', async () => {
    http.respond(...fullLoad());
    await store.refresh();
    http.requests.length = 0;
    http.respond(
      yoghurtWith(2),
      recordedOutcome(stockLog),
      recordedOutcome(consumeFixture),
      yoghurtWith(1),
      json({ ...volatileFixture.response.body, due_products: [] }),
    );
    await TestBed.inject(TransactionCoordinator).book({
      command: bookingCommand('consume', 3, { amount: 1 }),
      label: 'Consume 1 Pot of Greek yoghurt',
      expectedAmount: 2,
    });
    await vi.waitFor(() => {
      expect(store.items().find((item) => item.productId === 3)?.amount).toBe(1);
    });
    expect(store.counts().dueSoon).toBe(0);
    expect(store.details().get(3)?.stockAmount).toBe(1);
    expect(http.requests.map((request) => request.url)).not.toContain('/api/stock');
  });

  it('removes a product that ran out and adds one that came into stock', async () => {
    http.respond(...fullLoad());
    await store.refresh();
    http.respond(yoghurtWith(0), { kind: 'network' });
    await store.refreshProduct(3);
    expect(store.items().some((item) => item.productId === 3)).toBe(false);
    http.respond(
      json({ ...details.response.body, product: { ...details.response.body.product, id: 9 } }),
      recordedOutcome(volatileFixture),
    );
    await store.refreshProduct(9);
    expect(store.items().some((item) => item.productId === 9)).toBe(true);
    http.respond({ kind: 'network' }, recordedOutcome(volatileFixture));
    await store.refreshProduct(3);
    expect(store.items()).toHaveLength(5);
  });

  it('loads product details on demand and reports failures', async () => {
    http.respond(recordedOutcome(details), { kind: 'network' });
    expect((await store.loadProduct(3))?.product.name).toBe('Greek yoghurt');
    expect(store.details().has(3)).toBe(true);
    expect(await store.loadProduct(4)).toBeNull();
    expect(store.error()?.kind).toBe('Network');
  });

  it('refreshes when the app returns to the foreground after a while', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    http.respond(...fullLoad());
    await store.refresh();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(http.requests).toHaveLength(7);
    now = new Date(now.getTime() + FOCUS_REFRESH_AFTER_MS + 1);
    http.respond(...fullLoad());
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(http.requests).toHaveLength(14);
    });
    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(http.requests).toHaveLength(14);
    visibility.mockRestore();
  });

  it('saves and restores a snapshot that is shown as stale with its time', async () => {
    expect(store.snapshot()).toBeNull();
    http.respond(...fullLoad());
    await store.refresh();
    const snapshot = store.snapshot();
    expect(snapshot?.savedAt).toBe(now.toISOString());
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: HTTP_PORT, useValue: new FakeHttpPort() },
        { provide: CONNECTION_SOURCE, useValue: { current: () => Promise.resolve(null) } },
      ],
    });
    const offline = TestBed.inject(StockStore);
    if (!snapshot) throw new Error('No snapshot');
    offline.restore(JSON.parse(JSON.stringify(snapshot)) as typeof snapshot);
    expect(offline.items()).toHaveLength(5);
    expect(offline.counts().expired).toBe(1);
    expect(offline.locations().get(2)).toBe('Fridge');
    expect(offline.currency()).toBe('USD');
    expect(offline.stale()).toBe(true);
    expect(offline.lastUpdated()?.toISOString()).toBe(snapshot.savedAt);
  });

  it('keeps loaded stock on this device and shows it after a restart until a load arrives', async () => {
    http.respond(...fullLoad());
    await store.refresh();
    await vi.waitFor(() => {
      expect(localStorage.getItem(STOCK_CACHE_KEY)).not.toBeNull();
    });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: HTTP_PORT, useValue: new FakeHttpPort() },
        { provide: CLOCK, useValue: () => now },
        {
          provide: CONNECTION_SOURCE,
          useValue: {
            current: () =>
              Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
          },
        },
      ],
    });
    const restarted = TestBed.inject(StockStore);
    await vi.waitFor(() => {
      expect(restarted.items()).toHaveLength(5);
    });
    expect(restarted.stale()).toBe(true);
    expect(restarted.lastUpdated()).toEqual(now);
  });
});
