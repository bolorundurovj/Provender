import { TestBed } from '@angular/core/testing';
import higher from '../../../../test/fixtures/grocy/4.7.1/booking-inventory-higher.json';
import lower from '../../../../test/fixtures/grocy/4.7.1/booking-inventory-lower.json';
import transferFixture from '../../../../test/fixtures/grocy/4.7.1/booking-transfer.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import productLocations from '../../../../test/fixtures/grocy/4.7.1/stock-product-locations.json';
import notFound from '../../../../test/fixtures/grocy/4.7.1/stock-product-not-found.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { NEVER_DUE_DATE } from '../../api/grocy/stock.models';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CLOCK } from '../clock/clock';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { type Notification, NOTIFIER } from '../notifications/notifier';
import { StockStore } from '../stock/stock.store';
import { type InventoryDraft, type TransferDraft, TransactionDrafts } from './transaction-drafts';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

function setup() {
  const http = new RoutedHttpPort([
    [/GET .*products\/3\/locations/, () => recordedOutcome(productLocations)],
    [/GET .*products\/3$/, () => recordedOutcome(details)],
    [/GET .*products\/99/, () => recordedOutcome(notFound)],
    [/GET .*objects\/locations/, () => recordedOutcome(locationsFixture)],
    [/objects\/stock_log/, () => recordedOutcome(stockLog)],
    [
      /volatile/,
      () =>
        json({
          due_products: [],
          overdue_products: [],
          expired_products: [],
          missing_products: [],
        }),
    ],
  ]);
  const notices: Notification[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: HTTP_PORT, useValue: http },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 12, 13) },
      { provide: NOTIFIER, useValue: { show: (n: Notification) => notices.push(n) } },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  TestBed.inject(StockStore).restore({
    items: [],
    volatile: null,
    groups: [],
    locations: [
      [2, 'Fridge'],
      [3, 'Freezer'],
    ],
    units: [],
    dueSoonDays: 5,
    savedAt: new Date().toISOString(),
  });
  return { http, notices, drafts: TestBed.inject(TransactionDrafts) };
}

async function transferDraft(drafts: TransactionDrafts): Promise<TransferDraft> {
  const draft = await drafts.transfer(3);
  if (!('destinations' in draft)) throw new Error(draft.kind);
  return draft;
}

async function inventoryDraft(drafts: TransactionDrafts): Promise<InventoryDraft> {
  const draft = await drafts.inventory(3);
  if (!('hint' in draft)) throw new Error(draft.kind);
  return draft;
}

describe('TransactionDrafts.transfer', () => {
  it('moves from a location with stock to another location', async () => {
    const draft = await transferDraft(setup().drafts);
    expect(draft.title).toBe('Transfer · Greek yoghurt');
    expect(draft.defaults).toEqual({ amount: 1, fromId: 2, toId: null });
    expect(draft.destinations(2).map((choice) => choice.label)).toEqual(['Freezer', 'Pantry']);
    expect(draft.check({ amount: 1, fromId: 2, toId: null })).toEqual({
      error: null,
      hint: '2 Pots at Fridge',
      ready: false,
    });
    expect(draft.check({ amount: 3, fromId: 2, toId: 3 }).error).toBe('Only 2 Pots at Fridge.');
    expect(draft.check({ amount: 1, fromId: 2, toId: 2 }).error).toBe(
      'Choose a different destination.',
    );
    expect(draft.check({ amount: 1, fromId: 9, toId: 3 }).ready).toBe(false);
    expect(draft.saveLabel(2)).toBe('Transfer 2 Pots');
    expect(draft.unitFor(2)).toBe('Pots');
  });

  it('books the transfer and names both locations in the toast', async () => {
    const { http, notices, drafts } = setup();
    const draft = await transferDraft(drafts);
    expect(await draft.submit({ amount: 1, fromId: 2, toId: null })).toMatchObject({ ok: false });
    http.route(/POST .*products\/3\/transfer/, () => recordedOutcome(transferFixture));
    expect(await draft.submit({ amount: 1, fromId: 2, toId: 3 })).toEqual({ ok: true });
    const post = http.requests.find((request) => request.url.endsWith('/transfer'));
    expect(post?.body).toEqual({
      type: 'json',
      value: { amount: 1, location_id_from: 2, location_id_to: 3 },
    });
    expect(notices.at(-1)?.message).toBe(
      'Transferred 1 Pot of Greek yoghurt from Fridge to Freezer',
    );
  });

  it('reports a product that cannot be loaded', async () => {
    const { http, drafts } = setup();
    http.route(/GET .*products\/99\/locations/, () => recordedOutcome(notFound));
    expect(await drafts.transfer(99)).toMatchObject({ kind: 'NotFound' });
    expect(await drafts.inventory(99)).toMatchObject({ kind: 'NotFound' });
  });
});

describe('TransactionDrafts.inventory', () => {
  it('starts at the current amount and describes the difference', async () => {
    const draft = await inventoryDraft(setup().drafts);
    expect(draft.title).toBe('Inventory · Greek yoghurt');
    expect(draft.defaults).toEqual({ amount: 2, dueDate: '2026-12-19', locationId: 2 });
    expect(draft.dueChoices).toEqual([
      { label: 'Sat 19 Dec', date: '2026-12-19' },
      { label: 'Never overdue', date: NEVER_DUE_DATE },
    ]);
    expect([draft.hint(2), draft.hint(4), draft.hint(1)]).toEqual([
      'No change',
      'Adds 2 Pots',
      'Removes 1 Pot',
    ]);
    expect(await draft.submit({ ...draft.defaults, amount: -1 })).toMatchObject({ ok: false });
  });

  it('books a lower amount without due date and a higher one with it', async () => {
    const { http, notices, drafts } = setup();
    const draft = await inventoryDraft(drafts);
    http.route(/POST .*products\/3\/inventory/, () => recordedOutcome(lower));
    expect(await draft.submit({ ...draft.defaults, amount: 1 })).toEqual({ ok: true });
    expect(notices.at(-1)?.message).toBe('Stock amount of Greek yoghurt is now 1 Pot');
    http.route(/POST .*products\/3\/inventory/, () => recordedOutcome(higher));
    expect(await draft.submit({ amount: 5, dueDate: '2027-05-01', locationId: 3 })).toEqual({
      ok: true,
    });
    const posts = http.requests.filter((request) => request.url.endsWith('/inventory'));
    expect(posts.map((post) => post.body)).toEqual([
      { type: 'json', value: { new_amount: 1 } },
      { type: 'json', value: { new_amount: 5, best_before_date: '2027-05-01', location_id: 3 } },
    ]);
  });

  it('does not send an unchanged amount', async () => {
    const { http, notices, drafts } = setup();
    const draft = await inventoryDraft(drafts);
    expect(await draft.submit(draft.defaults)).toEqual({ ok: true });
    expect(notices.at(-1)?.message).toBe('Stock amount unchanged');
    expect(http.requests.some((request) => request.url.endsWith('/inventory'))).toBe(false);
  });
});
