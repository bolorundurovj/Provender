import { TestBed } from '@angular/core/testing';
import add from '../../../../test/fixtures/grocy/4.7.1/booking-add.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import storesFixture from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-locations.json';
import restricted from '../../../../test/fixtures/grocy/4.7.1/restricted-purchase.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import consumeFixture from '../../../../test/fixtures/grocy/4.7.1/booking-consume.json';
import insufficient from '../../../../test/fixtures/grocy/4.7.1/booking-consume-insufficient.json';
import openFixture from '../../../../test/fixtures/grocy/4.7.1/booking-open.json';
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
import { type ConsumeDraft, type PurchaseDraft, TransactionDrafts } from './transaction-drafts';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

function setup(product: unknown = details.response.body) {
  const http = new RoutedHttpPort([
    [/GET \/api\/stock\/products\/3$/, () => json(product)],
    [/GET \/api\/stock\/products\/99$/, () => recordedOutcome(notFound)],
    [/GET \/api\/stock\/products\/3\/locations/, () => recordedOutcome(productLocations)],
    [/shopping_locations/, () => recordedOutcome(storesFixture)],
    [/objects\/locations/, () => recordedOutcome(locationsFixture)],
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
  return { http, notices, drafts: TestBed.inject(TransactionDrafts) };
}

async function draftFor(drafts: TransactionDrafts, id = 3): Promise<PurchaseDraft> {
  const draft = await drafts.purchase(id);
  if (!('defaults' in draft)) {
    throw new Error(`no draft: ${draft.kind}`);
  }
  return draft;
}

describe('TransactionDrafts.purchase', () => {
  it('starts from the product defaults and the last price', async () => {
    const draft = await draftFor(setup().drafts);
    expect(draft.title).toBe('Purchase · Greek yoghurt');
    expect(draft.stockText).toBe('In stock: 2 Pots · default location Fridge');
    expect(draft.defaults).toEqual({
      amount: 1,
      dueDate: '2026-12-19',
      price: 1.5,
      storeId: 1,
      locationId: 2,
    });
    expect(draft.dueChoices).toEqual([
      { label: 'Sat 19 Dec', date: '2026-12-19' },
      { label: 'Tue 22 Dec', date: '2026-12-22' },
      { label: 'Never overdue', date: NEVER_DUE_DATE },
    ]);
    expect(draft.defaultDueText).toBe('7 days after purchase');
    expect(draft.saveLabel(1)).toBe('Purchase 1 Pot');
    expect(draft.saveLabel(3)).toBe('Purchase 3 Pots');
    expect([draft.unitFor(1), draft.unitFor(2)]).toEqual(['Pot', 'Pots']);
    expect(draft.stores).toEqual([{ id: 1, label: 'Supermarket' }]);
  });

  it('offers only Never overdue for products that never go off', async () => {
    const body = details.response.body;
    const never = {
      ...body,
      stock_amount_opened: 1,
      last_price: null,
      product: { ...body.product, default_best_before_days: -1, shopping_location_id: null },
    };
    const draft = await draftFor(setup(never).drafts);
    expect(draft.dueChoices).toEqual([{ label: 'Never overdue', date: NEVER_DUE_DATE }]);
    expect(draft.defaults).toMatchObject({ dueDate: NEVER_DUE_DATE, price: null, storeId: 1 });
    expect(draft.defaultDueText).toBe('never overdue');
    expect(draft.stockText).toBe('In stock: 2 Pots (1 opened) · default location Fridge');
  });

  it('reports a product that cannot be loaded', async () => {
    expect(await setup().drafts.purchase(99)).toMatchObject({ kind: 'NotFound' });
  });

  it('books the purchase through the coordinator and offers Undo', async () => {
    const { http, notices, drafts } = setup();
    const draft = await draftFor(drafts);
    http.route(/POST \/api\/stock\/products\/3\/add/, () => recordedOutcome(add));
    const result = await draft.submit({
      amount: 2,
      dueDate: '2027-06-01',
      price: 2.25,
      storeId: 1,
      locationId: 3,
    });
    expect(result).toEqual({ ok: true });
    const post = http.requests.find((request) => request.url.endsWith('/add'));
    expect(post?.body).toEqual({ type: 'json', value: add.request.body });
    expect(notices.at(-1)?.message).toBe('Added 2 Pots of Greek yoghurt to stock');
    expect(notices.at(-1)?.undo).toBeTypeOf('function');
  });

  it('leaves out an unknown price and store and refuses an empty amount', async () => {
    const { http, drafts } = setup();
    const draft = await draftFor(drafts);
    expect(await draft.submit({ ...draft.defaults, amount: 0 })).toEqual({
      ok: false,
      message: 'Enter an amount greater than 0.',
    });
    http.route(/POST \/api\/stock\/products\/3\/add/, () => recordedOutcome(add));
    await draft.submit({ ...draft.defaults, price: null, storeId: null });
    const post = http.requests.find((request) => request.url.endsWith('/add'));
    expect(post?.body).toEqual({
      type: 'json',
      value: { amount: 1, best_before_date: '2026-12-19', location_id: 2 },
    });
  });

  it('keeps the message when Grocy refuses the purchase', async () => {
    const { http, drafts } = setup();
    const draft = await draftFor(drafts);
    http.route(/POST \/api\/stock\/products\/3\/add/, () => recordedOutcome(restricted));
    const result = await draft.submit(draft.defaults);
    expect(result).toEqual({
      ok: false,
      message: 'Greek yoghurt: “Purchase 1 Pot” was not saved. Permission missing: STOCK_PURCHASE',
    });
  });
});

async function consumeDraft(
  drafts: TransactionDrafts,
  kind: 'consume' | 'open' = 'consume',
): Promise<ConsumeDraft> {
  const draft = await drafts.consume(3, kind);
  if (!('defaults' in draft)) {
    throw new Error(`no draft: ${draft.kind}`);
  }
  return draft;
}

describe('TransactionDrafts.consume', () => {
  it('offers the locations with stock and checks the amount against them', async () => {
    const draft = await consumeDraft(setup().drafts);
    expect(draft.title).toBe('Consume · Greek yoghurt');
    expect(draft.defaults).toEqual({ amount: 1, locationId: null, spoiled: false });
    expect(draft.locations).toEqual([{ id: 2, name: 'Fridge', label: 'Fridge (2)', available: 2 }]);
    expect(draft.check({ amount: 2, locationId: null, spoiled: false })).toEqual({
      error: null,
      hint: '2 Pots available',
    });
    expect(draft.check({ amount: 3, locationId: 2, spoiled: false })).toEqual({
      error: 'Only 2 Pots in stock at Fridge.',
      hint: null,
    });
    expect(draft.available(9)).toBe(0);
    expect(draft.saveLabel(2)).toBe('Consume 2 Pots');
    expect(draft.insufficient(2, 1)).toEqual({
      title: 'Only 1 Pot of Greek yoghurt in stock',
      body: 'You entered 2. Consume the 1 Pot in stock, or use Inventory if the stock amount is wrong.',
    });
  });

  it('consumes as spoiled from one location and says so in the toast', async () => {
    const { http, notices, drafts } = setup();
    const draft = await consumeDraft(drafts);
    http.route(/POST \/api\/stock\/products\/3\/consume/, () => recordedOutcome(consumeFixture));
    expect(await draft.submit({ amount: 1, locationId: 2, spoiled: true })).toEqual({ ok: true });
    const post = http.requests.find((request) => request.url.endsWith('/consume'));
    expect(post?.body).toEqual({
      type: 'json',
      value: { amount: 1, spoiled: true, location_id: 2 },
    });
    expect(notices.at(-1)?.message).toBe('Removed 1 Pot of Greek yoghurt from stock (spoiled)');
  });

  it('returns the amount Grocy has when there is not enough stock', async () => {
    const { http, drafts } = setup();
    const draft = await consumeDraft(drafts);
    http.route(/POST \/api\/stock\/products\/3\/consume/, () => recordedOutcome(insufficient));
    const result = await draft.submit({ amount: 5, locationId: null, spoiled: false });
    expect(result).toMatchObject({ ok: false, available: 2 });
    expect(await draft.submit({ amount: 0, locationId: null, spoiled: false })).toMatchObject({
      ok: false,
      message: 'Enter an amount greater than 0.',
    });
  });

  it('marks an amount as opened against the unopened stock', async () => {
    const { http, notices, drafts } = setup();
    const draft = await consumeDraft(drafts, 'open');
    expect(draft.title).toBe('Mark as opened · Greek yoghurt');
    expect(draft.saveLabel(1)).toBe('Mark as opened');
    expect(draft.check({ amount: 3, locationId: null, spoiled: false }).error).toBe(
      'Only 2 Pots unopened in stock.',
    );
    expect(draft.check({ amount: 1, locationId: null, spoiled: false }).hint).toBe(
      '2 Pots unopened',
    );
    http.route(/POST \/api\/stock\/products\/3\/open/, () => recordedOutcome(openFixture));
    expect(await draft.submit(draft.defaults)).toEqual({ ok: true });
    const post = http.requests.find((request) => request.url.endsWith('/open'));
    expect(post?.body).toEqual({ type: 'json', value: { amount: 1 } });
    expect(notices.at(-1)?.message).toBe('Marked 1 Pot of Greek yoghurt as opened');
  });

  it('reports a product that cannot be loaded', async () => {
    const { http, drafts } = setup();
    http.route(/products\/99\/locations/, () => recordedOutcome(notFound));
    expect(await drafts.consume(99)).toMatchObject({ kind: 'NotFound' });
  });
});
