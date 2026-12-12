import * as v from 'valibot';
import add from '../../../../test/fixtures/grocy/4.7.1/booking-add.json';
import consumeFixture from '../../../../test/fixtures/grocy/4.7.1/booking-consume.json';
import consumeZero from '../../../../test/fixtures/grocy/4.7.1/booking-consume-zero.json';
import insufficient from '../../../../test/fixtures/grocy/4.7.1/booking-consume-insufficient.json';
import openInsufficient from '../../../../test/fixtures/grocy/4.7.1/booking-open-insufficient.json';
import transferFixture from '../../../../test/fixtures/grocy/4.7.1/booking-transfer.json';
import transferInsufficient from '../../../../test/fixtures/grocy/4.7.1/booking-transfer-insufficient.json';
import restricted from '../../../../test/fixtures/grocy/4.7.1/restricted-consume.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import locations from '../../../../test/fixtures/grocy/4.7.1/stock-product-locations-after-transfer.json';
import productNotFound from '../../../../test/fixtures/grocy/4.7.1/stock-product-not-found.json';
import undoAgain from '../../../../test/fixtures/grocy/4.7.1/transaction-undo-again.json';
import undoOk from '../../../../test/fixtures/grocy/4.7.1/transaction-undo.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { ApiClient } from '../core/api-client';
import {
  bookingCommand,
  bookingResultSchema,
  consume,
  inventory,
  open,
  purchase,
  sendBooking,
  transfer,
  undoBooking,
  undoTransaction,
} from './bookings';

function client(http: FakeHttpPort): ApiClient {
  return new ApiClient(http, {
    current: () => Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
  });
}

describe('booking request builders', () => {
  it('builds a purchase with only the given fields', () => {
    expect(
      purchase(5, { amount: 2, dueDate: '2027-06-01', price: 2.25, locationId: 3 }),
    ).toMatchObject({
      method: 'POST',
      path: 'stock/products/5/add',
      body: {
        type: 'json',
        value: { amount: 2, best_before_date: '2027-06-01', price: 2.25, location_id: 3 },
      },
    });
    expect(purchase(5, { amount: 1 }).body).toEqual({ type: 'json', value: { amount: 1 } });
  });

  it('builds consume, spoiled and per-entry consume', () => {
    expect(consume(5, { amount: 1 }).body).toEqual({
      type: 'json',
      value: { amount: 1, spoiled: false },
    });
    expect(
      consume(3, { amount: 1, spoiled: true, stockEntryId: 'abc', locationId: 2 }),
    ).toMatchObject({
      path: 'stock/products/3/consume',
      body: { value: { amount: 1, spoiled: true, stock_entry_id: 'abc', location_id: 2 } },
    });
  });

  it('builds open, transfer and inventory', () => {
    expect(open(5, { amount: 1 })).toMatchObject({
      path: 'stock/products/5/open',
      body: { value: { amount: 1 } },
    });
    expect(transfer(5, { amount: 1, fromLocationId: 3, toLocationId: 2 })).toMatchObject({
      path: 'stock/products/5/transfer',
      body: { value: { amount: 1, location_id_from: 3, location_id_to: 2 } },
    });
    expect(inventory(5, { newAmount: 1 })).toMatchObject({
      path: 'stock/products/5/inventory',
      body: { value: { new_amount: 1 } },
    });
  });

  it('builds undo requests', () => {
    expect(undoTransaction('6b1d3796').path).toBe('stock/transactions/6b1d3796/undo');
    expect(undoBooking(7).path).toBe('stock/bookings/7/undo');
  });

  it('records the source location of commands that need one', () => {
    expect(
      bookingCommand('transfer', 5, { amount: 1, fromLocationId: 3, toLocationId: 2 }).locationId,
    ).toBe(3);
    expect(bookingCommand('consume', 5, { amount: 1, locationId: 2 }).locationId).toBe(2);
    expect(bookingCommand('open', 5, { amount: 1 })).not.toHaveProperty('locationId');
    expect(bookingCommand('purchase', 5, { amount: 1 }).request.path).toBe('stock/products/5/add');
    expect(bookingCommand('inventory', 5, { newAmount: 3 }).request.path).toBe(
      'stock/products/5/inventory',
    );
  });
});

describe('booking results', () => {
  it('returns the transaction id and rows of a booking', () => {
    const result = v.parse(bookingResultSchema, add.response.body);
    expect(result.transactionId).toBe('6b1d379620733');
    expect(result.entries).toHaveLength(1);
  });

  it('keeps both rows of a transfer under one transaction', () => {
    const result = v.parse(bookingResultSchema, transferFixture.response.body);
    expect(result.entries.map((row) => row.type)).toEqual(['transfer_from', 'transfer_to']);
  });

  it('rejects an empty result and rows from different transactions', () => {
    expect(v.safeParse(bookingResultSchema, []).success).toBe(false);
    const [row] = consumeFixture.response.body;
    const mixed = [row, { ...row, id: 99, transaction_id: 'other' }];
    expect(v.safeParse(bookingResultSchema, mixed).success).toBe(false);
  });

  it('accepts an undo confirmation and maps a repeated undo to Validation', async () => {
    const http = new FakeHttpPort().respond(recordedOutcome(undoOk), recordedOutcome(undoAgain));
    const api = client(http);
    expect(await api.request(undoTransaction('t'))).toEqual({ ok: true, value: null });
    expect(await api.request(undoTransaction('t'))).toMatchObject({
      ok: false,
      error: { kind: 'Validation', message: 'This transaction was not found or already undone' },
    });
  });
});

describe('sendBooking', () => {
  it('returns a confirmed booking unchanged', async () => {
    const http = new FakeHttpPort().respond(recordedOutcome(consumeFixture));
    const outcome = await sendBooking(client(http), bookingCommand('consume', 5, { amount: 1 }));
    expect(outcome).toMatchObject({ ok: true, value: { transactionId: '6b1d3796426af' } });
    expect(http.requests).toHaveLength(1);
  });

  it('reads the product to report the available amount for insufficient stock', async () => {
    const http = new FakeHttpPort().respond(
      recordedOutcome(insufficient),
      recordedOutcome(details),
    );
    const outcome = await sendBooking(client(http), bookingCommand('consume', 3, { amount: 50 }));
    expect(outcome).toEqual({
      ok: false,
      error: {
        kind: 'InsufficientStock',
        message:
          'Amount to be consumed cannot be > current stock amount (if supplied, at the desired location)',
        productId: 3,
        available: 2,
        service: 'grocy',
        method: 'POST',
        path: 'stock/products/3/consume',
      },
    });
    expect(http.lastRequest.url).toBe('/api/stock/products/3');
  });

  it('reports unopened stock as available when opening', async () => {
    const opened = { ...details.response.body, stock_amount_opened: 1 };
    const http = new FakeHttpPort().respond(
      recordedOutcome(openInsufficient),
      recordedOutcome({ ...details, response: { ...details.response, body: opened } }),
    );
    const outcome = await sendBooking(client(http), bookingCommand('open', 3, { amount: 5 }));
    expect(outcome).toMatchObject({
      ok: false,
      error: { kind: 'InsufficientStock', available: 1 },
    });
  });

  it('reports the amount at the source location for a transfer', async () => {
    const http = new FakeHttpPort().respond(
      recordedOutcome(transferInsufficient),
      recordedOutcome(locations),
    );
    const outcome = await sendBooking(
      client(http),
      bookingCommand('transfer', 5, { amount: 50, fromLocationId: 3, toLocationId: 2 }),
    );
    expect(outcome).toMatchObject({
      ok: false,
      error: { kind: 'InsufficientStock', available: 2 },
    });
    expect(http.lastRequest.url).toBe('/api/stock/products/5/locations');
  });

  it('reports zero when the product has no stock at the chosen location', async () => {
    const http = new FakeHttpPort().respond(
      recordedOutcome(insufficient),
      recordedOutcome(locations),
    );
    const outcome = await sendBooking(
      client(http),
      bookingCommand('consume', 5, { amount: 1, locationId: 4 }),
    );
    expect(outcome).toMatchObject({
      ok: false,
      error: { kind: 'InsufficientStock', available: 0 },
    });
  });

  it.each([
    ['product details', productNotFound, bookingCommand('consume', 3, { amount: 50 })],
    [
      'product locations',
      productNotFound,
      bookingCommand('consume', 3, { amount: 50, locationId: 2 }),
    ],
  ])('keeps the original error when reading %s fails', async (_name, failure, command) => {
    const http = new FakeHttpPort().respond(
      recordedOutcome(insufficient),
      recordedOutcome(failure),
    );
    expect(await sendBooking(client(http), command)).toMatchObject({
      ok: false,
      error: { kind: 'Validation' },
    });
  });

  it.each([
    ['another validation error', consumeZero, bookingCommand('consume', 5, { amount: 0 })],
    ['a permission error', restricted, bookingCommand('consume', 5, { amount: 1 })],
    ['a purchase validation error', insufficient, bookingCommand('purchase', 5, { amount: 1 })],
  ])('passes %s through without a follow-up read', async (_name, fixture, command) => {
    const http = new FakeHttpPort().respond(recordedOutcome(fixture));
    const outcome = await sendBooking(client(http), command);
    expect(outcome.ok).toBe(false);
    expect(http.requests).toHaveLength(1);
  });
});
