import { TestBed } from '@angular/core/testing';
import add from '../../../../test/fixtures/grocy/4.7.1/booking-add.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import storesFixture from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-locations.json';
import restricted from '../../../../test/fixtures/grocy/4.7.1/restricted-purchase.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import notFound from '../../../../test/fixtures/grocy/4.7.1/stock-product-not-found.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { NEVER_DUE_DATE } from '../../api/grocy/stock.models';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CLOCK } from '../clock/clock';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { type Notification, NOTIFIER } from '../notifications/notifier';
import { type PurchaseDraft, TransactionDrafts } from './transaction-drafts';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

function setup(product: unknown = details.response.body) {
  const http = new RoutedHttpPort([
    [/GET \/api\/stock\/products\/3$/, () => json(product)],
    [/GET \/api\/stock\/products\/99$/, () => recordedOutcome(notFound)],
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
    expect(notices.at(-1)?.message).toBe('Purchased 2 Pots of Greek yoghurt');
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
