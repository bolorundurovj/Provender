import * as v from 'valibot';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ApiClient, ApiRequest } from '../../src/app/api/core/api-client';
import {
  type BookingResult,
  bookingCommand,
  consume,
  inventory,
  open,
  purchase,
  sendBooking,
  transfer,
  undoBooking,
  undoTransaction,
} from '../../src/app/api/grocy/bookings';
import {
  getProductDetails,
  getProductEntries,
  getProductLocations,
  getStock,
  getStockLog,
} from '../../src/app/api/grocy/stock';
import { testClient } from '../support/testenv';

async function value<T>(client: ApiClient, request: ApiRequest<T>): Promise<T> {
  const result = await client.request(request);
  if (!result.ok) {
    throw new Error(`${result.error.kind} for ${request.method} ${request.path}`);
  }
  return result.value;
}

describe('booking and undo contracts against the test Grocy', () => {
  let client: ApiClient;
  let peas: number;
  let yoghurt: number;
  let fridge: number;
  let freezer: number;
  let pending: string[] = [];

  const amountOf = async (productId: number): Promise<number> =>
    (await value(client, getProductDetails(productId))).stockAmount;

  async function book(request: ApiRequest<BookingResult>): Promise<BookingResult> {
    const result = await value(client, request);
    pending.push(result.transactionId);
    return result;
  }

  async function undo(transactionId: string): Promise<void> {
    await value(client, undoTransaction(transactionId));
    pending = pending.filter((id) => id !== transactionId);
  }

  beforeAll(async () => {
    client = testClient();
    const stock = await value(client, getStock());
    const idOf = (name: string): number => {
      const item = stock.find((entry) => entry.product.name === name);
      if (!item) {
        throw new Error(`Seeded product ${name} is missing; run npm run testenv:reset`);
      }
      return item.productId;
    };
    peas = idOf('Frozen peas');
    yoghurt = idOf('Greek yoghurt');
    const locations = await value(client, {
      service: 'grocy',
      method: 'GET',
      path: 'objects/locations',
      schema: v.array(v.object({ id: v.number(), name: v.string() })),
    });
    const locationId = (name: string): number => {
      const location = locations.find((entry) => entry.name === name);
      if (!location) {
        throw new Error(`Seeded location ${name} is missing`);
      }
      return location.id;
    };
    fridge = locationId('Fridge');
    freezer = locationId('Freezer');
    expect(await amountOf(peas)).toBe(3);
  });

  afterEach(async () => {
    for (const transactionId of pending.reverse()) {
      await client.request(undoTransaction(transactionId));
    }
    pending = [];
    expect(await amountOf(peas)).toBe(3);
  });

  it('purchase adds stock and undo removes it', async () => {
    const result = await book(purchase(peas, { amount: 2, dueDate: '2027-06-01', price: 2.25 }));
    expect(result.entries[0]).toMatchObject({ type: 'purchase', amount: 2, price: 2.25 });
    expect(await amountOf(peas)).toBe(5);
    await undo(result.transactionId);
    expect(await amountOf(peas)).toBe(3);
  });

  it('consume removes stock and undo restores it', async () => {
    const result = await book(consume(peas, { amount: 1 }));
    expect(result.entries[0]).toMatchObject({ type: 'consume', amount: -1, spoiled: false });
    expect(await amountOf(peas)).toBe(2);
    await undo(result.transactionId);
    expect(await amountOf(peas)).toBe(3);
  });

  it('consume spoiled is recorded as spoiled in the stock log', async () => {
    const result = await book(consume(peas, { amount: 1, spoiled: true }));
    const log = await value(client, getStockLog({ productId: peas, limit: 1 }));
    expect(log[0]).toMatchObject({ transactionId: result.transactionId, spoiled: true });
    await undo(result.transactionId);
    expect(await amountOf(peas)).toBe(3);
  });

  it('consume of one stock entry books against that entry', async () => {
    const [entry] = await value(client, getProductEntries(yoghurt));
    if (!entry) {
      throw new Error('Greek yoghurt has no stock entry');
    }
    const result = await book(consume(yoghurt, { amount: 1, stockEntryId: entry.stockId }));
    expect(result.entries.every((row) => row.stockId === entry.stockId)).toBe(true);
    expect(await amountOf(yoghurt)).toBe(1);
    await undo(result.transactionId);
    expect(await amountOf(yoghurt)).toBe(2);
  });

  it('open marks stock as opened and undo reverts it', async () => {
    const result = await book(open(peas, { amount: 1 }));
    expect((await value(client, getProductDetails(peas))).stockAmountOpened).toBe(1);
    await undo(result.transactionId);
    expect((await value(client, getProductDetails(peas))).stockAmountOpened).toBe(0);
  });

  it('transfer moves stock between locations and undo moves it back', async () => {
    const result = await book(
      transfer(peas, { amount: 1, fromLocationId: freezer, toLocationId: fridge }),
    );
    const amounts = async (): Promise<Record<number, number>> =>
      Object.fromEntries(
        (await value(client, getProductLocations(peas))).map((row) => [row.locationId, row.amount]),
      );
    expect(await amounts()).toEqual({ [freezer]: 2, [fridge]: 1 });
    await undo(result.transactionId);
    expect(await amounts()).toEqual({ [freezer]: 3 });
  });

  it('inventory to a lower and a higher amount books the difference', async () => {
    const lower = await book(inventory(peas, { newAmount: 1 }));
    expect(lower.entries[0]).toMatchObject({ type: 'inventory-correction', amount: -2 });
    expect(await amountOf(peas)).toBe(1);
    await undo(lower.transactionId);
    const higher = await book(inventory(peas, { newAmount: 5, dueDate: '2027-05-01' }));
    expect(higher.entries[0]).toMatchObject({ type: 'inventory-correction', amount: 2 });
    expect(await amountOf(peas)).toBe(5);
    await undo(higher.transactionId);
    expect(await amountOf(peas)).toBe(3);
  });

  it('undo by booking id restores a single-row booking', async () => {
    const result = await book(consume(peas, { amount: 1 }));
    const [row] = result.entries;
    if (!row) {
      throw new Error('Consume returned no rows');
    }
    await value(client, undoBooking(row.id));
    pending = [];
    expect(await amountOf(peas)).toBe(3);
  });

  it('a second undo of the same transaction is rejected', async () => {
    const result = await book(consume(peas, { amount: 1 }));
    await undo(result.transactionId);
    expect(await client.request(undoTransaction(result.transactionId))).toMatchObject({
      ok: false,
      error: { kind: 'Validation' },
    });
  });

  it('insufficient stock returns the available amount', async () => {
    const outcome = await sendBooking(client, bookingCommand('consume', peas, { amount: 50 }));
    expect(outcome).toMatchObject({
      ok: false,
      error: { kind: 'InsufficientStock', productId: peas, available: 3 },
    });
  });

  it('insufficient stock at a location returns the amount there', async () => {
    const outcome = await sendBooking(
      client,
      bookingCommand('transfer', peas, {
        amount: 5,
        fromLocationId: freezer,
        toLocationId: fridge,
      }),
    );
    expect(outcome).toMatchObject({
      ok: false,
      error: { kind: 'InsufficientStock', available: 3 },
    });
  });
});
