import placeEntries from '../../../../test/fixtures/grocy/4.7.1/stock-locations-entries.json';
import * as v from 'valibot';
import byBarcode from '../../../../test/fixtures/grocy/4.7.1/stock-by-barcode.json';
import byBarcodeUnknown from '../../../../test/fixtures/grocy/4.7.1/stock-by-barcode-unknown.json';
import lookupFound from '../../../../test/fixtures/grocy/4.7.1/external-lookup-unknown.json';
import lookupNone from '../../../../test/fixtures/grocy/4.7.1/external-lookup-not-found.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import detailsOut from '../../../../test/fixtures/grocy/4.7.1/stock-product-details-out-of-stock.json';
import entries from '../../../../test/fixtures/grocy/4.7.1/stock-product-entries.json';
import productNotFound from '../../../../test/fixtures/grocy/4.7.1/stock-product-not-found.json';
import stock from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log.json';
import spoiledRow from '../../../../test/fixtures/grocy/4.7.1/stock-log-spoiled-row.json';
import transfer from '../../../../test/fixtures/grocy/4.7.1/booking-transfer.json';
import volatile from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { ApiClient } from '../core/api-client';
import {
  getProductByBarcode,
  getProductDetails,
  getProductEntries,
  getLocationEntries,
  getStock,
  getStockLog,
  getVolatileStock,
  lookupExternalBarcode,
} from './stock';
import { stockLogEntrySchema } from './stock.schemas';
import { addDays, stockStatus } from './stock-status';

const RECORDED_ON = '2026-12-12';

function client(http: FakeHttpPort): ApiClient {
  return new ApiClient(http, {
    current: () => Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
  });
}

describe('stock read contracts', () => {
  it('reads entries at a location', () => {
    const request = getLocationEntries(2);
    expect('/api/' + request.path).toBe(placeEntries.request.path);
    expect(v.parse(request.schema, placeEntries.response.body).map((e) => e.productId)).toEqual([
      1, 3, 4, 3,
    ]);
  });
  it('maps the current stock overview', () => {
    const items = v.parse(getStock().schema, stock.response.body);
    expect(items.map((item) => item.product.name)).toEqual([
      'Milk',
      'Bread',
      'Greek yoghurt',
      'Eggs',
      'Frozen peas',
    ]);
    expect(items[0]).toMatchObject({
      productId: 1,
      amount: 1,
      amountOpened: 0,
      value: 1.5,
      nextDueDate: '2026-12-10',
      product: { dueType: 'expiration', quickConsumeAmount: 1, active: true },
    });
  });

  it('passes due soon days and separates overdue from expired', () => {
    const request = getVolatileStock(7);
    expect(request.query).toEqual({ due_soon_days: 7 });
    const result = v.parse(request.schema, volatile.response.body);
    const names = (list: readonly { product: { name: string } }[]): string[] =>
      list.map((item) => item.product.name);
    expect(names(result.expired)).toEqual(['Milk']);
    expect(names(result.overdue)).toEqual(['Bread']);
    expect(names(result.dueSoon)).toEqual(['Greek yoghurt']);
    expect(result.belowMin).toEqual([
      { productId: 4, name: 'Eggs', amountMissing: 4, partlyInStock: true },
    ]);
  });

  it('maps product details including units, prices and barcodes', () => {
    expect(getProductDetails(3).path).toBe('stock/products/3');
    const result = v.parse(getProductDetails(3).schema, details.response.body);
    expect(result).toMatchObject({
      product: { id: 3, name: 'Greek yoghurt', dueType: 'bestBefore' },
      barcodes: [],
      stockAmount: 2,
      quantityUnitStock: { name: 'Pot', namePlural: 'Pots' },
      lastPrice: 1.5,
      nextDueDate: '2026-12-14',
      locationName: 'Fridge',
    });
    expect(v.parse(getProductDetails(6).schema, detailsOut.response.body)).toMatchObject({
      stockAmount: 0,
      lastPrice: null,
      nextDueDate: null,
      lastPurchased: null,
    });
  });

  it('maps product details without a location', () => {
    const withoutLocation = { ...details.response.body, location: null };
    expect(v.parse(getProductDetails(3).schema, withoutLocation).locationName).toBeNull();
  });

  it('maps stock entries with the stock id used for per-entry bookings', () => {
    expect(getProductEntries(3).path).toBe('stock/products/3/entries');
    expect(v.parse(getProductEntries(3).schema, entries.response.body)).toEqual([
      {
        id: 3,
        stockId: '6b1d3708d3ca5',
        productId: 3,
        amount: 2,
        open: false,
        openedDate: null,
        dueDate: '2026-12-14',
        purchasedDate: '2026-12-12',
        locationId: 2,
        shoppingLocationId: 1,
        price: 1.5,
        note: null,
      },
    ]);
  });

  it('finds a product by barcode and encodes the barcode in the path', () => {
    expect(getProductByBarcode('a/b c').path).toBe('stock/products/by-barcode/a%2Fb%20c');
    const result = v.parse(getProductByBarcode('4008452011004').schema, byBarcode.response.body);
    expect(result.product.name).toBe('Milk');
    expect(result.barcodes).toEqual(['4008452011004']);
  });

  it.each([
    ['unknown barcode', byBarcodeUnknown, getProductByBarcode('5201054017135')],
    ['unknown product', productNotFound, getProductDetails(999)],
  ])('returns a typed NotFound for an %s', async (_name, fixture, request) => {
    const http = new FakeHttpPort().respond(recordedOutcome(fixture));
    const result = await client(http).request(request);
    expect(result).toMatchObject({ ok: false, error: { kind: 'NotFound' } });
  });

  it('maps an external lookup and an empty lookup result', async () => {
    expect(
      v.parse(lookupExternalBarcode('5201054017135').schema, lookupFound.response.body),
    ).toEqual({
      name: 'Total 5%',
      barcode: '5201054017135',
      locationId: 2,
      quantityUnitPurchaseId: 2,
      quantityUnitStockId: 2,
      imageUrl:
        'https://images.openfoodfacts.org/images/products/520/105/401/7135/front_en.28.400.jpg',
    });
    const http = new FakeHttpPort().respond(recordedOutcome(lookupNone));
    expect(await client(http).request(lookupExternalBarcode('0000000000017'))).toEqual({
      ok: true,
      value: null,
    });
  });

  it('pages the stock journal newest first and filters by product', () => {
    expect(getStockLog().query).toEqual({ order: 'id:desc', limit: 50, offset: 0 });
    expect(getStockLog({ productId: 3, limit: 5, offset: 10 }).query).toEqual({
      order: 'id:desc',
      limit: 5,
      offset: 10,
      'query[]': ['product_id=3'],
    });
    const rows = v.parse(getStockLog().schema, stockLog.response.body);
    expect(rows[0]).toMatchObject({
      id: 1,
      type: 'purchase',
      transactionId: '6b1d3708ae4d7',
      spoiled: false,
      undone: false,
    });
  });

  it('maps spoiled and transfer journal rows', () => {
    expect(v.parse(stockLogEntrySchema, spoiledRow.response.body)).toMatchObject({
      type: 'consume',
      amount: -1,
      spoiled: true,
    });
    const rows = v.parse(v.array(stockLogEntrySchema), transfer.response.body);
    expect(rows.map((row) => row.type)).toEqual(['transfer_from', 'transfer_to']);
    expect(rows[0]?.correlationId).toBe(rows[1]?.correlationId);
  });

  it('rejects a journal row with an unknown transaction type', () => {
    const row = { ...spoiledRow.response.body, transaction_type: 'teleport' };
    expect(v.safeParse(stockLogEntrySchema, row).success).toBe(false);
  });

  it('treats the never-due date as no due date', () => {
    const [first] = stock.response.body;
    const neverDue = { ...first, best_before_date: '2999-12-31' };
    expect(v.parse(getStock().schema, [neverDue])[0]?.nextDueDate).toBeNull();
  });
});

describe('stockStatus', () => {
  it('derives the same status as Grocy for every seeded product', () => {
    const items = v.parse(getStock().schema, stock.response.body);
    const groups = v.parse(getVolatileStock(5).schema, volatile.response.body);
    const belowMin = new Set(groups.belowMin.map((item) => item.productId));
    const derived = Object.fromEntries(
      items.map((item) => [
        item.product.name,
        stockStatus(
          {
            nextDueDate: item.nextDueDate,
            dueType: item.product.dueType,
            belowMin: belowMin.has(item.productId),
          },
          RECORDED_ON,
          5,
        ),
      ]),
    );
    expect(derived).toEqual({
      Milk: 'expired',
      Bread: 'overdue',
      'Greek yoghurt': 'dueSoon',
      Eggs: 'belowMin',
      'Frozen peas': 'ok',
    });
  });

  it.each([
    [{ nextDueDate: '2026-12-11', dueType: 'expiration', belowMin: true }, 'expired'],
    [{ nextDueDate: '2026-12-11', dueType: 'bestBefore', belowMin: true }, 'overdue'],
    [{ nextDueDate: '2026-12-12', dueType: 'expiration', belowMin: false }, 'dueSoon'],
    [{ nextDueDate: '2026-12-17', dueType: 'bestBefore', belowMin: false }, 'dueSoon'],
    [{ nextDueDate: '2026-12-18', dueType: 'bestBefore', belowMin: false }, 'ok'],
    [{ nextDueDate: null, dueType: 'bestBefore', belowMin: true }, 'belowMin'],
    [{ nextDueDate: null, dueType: 'bestBefore', belowMin: false }, 'ok'],
  ] as const)('maps %j to %s', (input, expected) => {
    expect(stockStatus(input, RECORDED_ON, 5)).toBe(expected);
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-30', 5)).toBe('2027-01-04');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});
