import * as v from 'valibot';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ApiClient } from '../../src/app/api/core/api-client';
import {
  getProductByBarcode,
  getProductDetails,
  getProductEntries,
  getStock,
  getStockLog,
  getVolatileStock,
  lookupExternalBarcode,
} from '../../src/app/api/grocy/stock';
import { stockStatus } from '../../src/app/api/grocy/stock-status';
import { testClient } from '../support/testenv';

const DUE_SOON_DAYS = 5;

async function value<T>(
  client: ApiClient,
  request: Parameters<ApiClient['request']>[0] & { schema: v.GenericSchema<unknown, T> },
): Promise<T> {
  const result = await client.request(request);
  if (!result.ok) {
    throw new Error(`${result.error.kind} for ${request.path}`);
  }
  return result.value;
}

async function serverToday(client: ApiClient): Promise<string> {
  const time = await value(client, {
    service: 'grocy',
    method: 'GET',
    path: 'system/time',
    schema: v.object({ time_local: v.string() }),
  });
  return time.time_local.slice(0, 10);
}

describe('stock read contracts against the test Grocy', () => {
  let client: ApiClient;
  let productIds: Record<string, number>;

  beforeAll(async () => {
    client = testClient();
    const stock = await value(client, getStock());
    productIds = Object.fromEntries(stock.map((item) => [item.product.name, item.productId]));
  });

  function idOf(name: string): number {
    const id = productIds[name];
    if (id === undefined) {
      throw new Error(`Seeded product ${name} is missing; run npm run testenv:reset`);
    }
    return id;
  }

  it('GET /stock lists every seeded product in stock', async () => {
    const stock = await value(client, getStock());
    expect(stock.map((item) => item.product.name).sort()).toEqual(
      ['Bread', 'Eggs', 'Frozen peas', 'Greek yoghurt', 'Milk'].sort(),
    );
  });

  it('GET /stock/volatile groups the seeded products', async () => {
    const volatile = await value(client, getVolatileStock(DUE_SOON_DAYS));
    expect(volatile.expired.map((item) => item.product.name)).toEqual(['Milk']);
    expect(volatile.overdue.map((item) => item.product.name)).toEqual(['Bread']);
    expect(volatile.dueSoon.map((item) => item.product.name)).toEqual(['Greek yoghurt']);
    expect(volatile.belowMin.map((item) => item.name)).toEqual(['Eggs']);
  });

  it('derives the same status as Grocy for every seeded product', async () => {
    const [stock, volatile, today] = await Promise.all([
      value(client, getStock()),
      value(client, getVolatileStock(DUE_SOON_DAYS)),
      serverToday(client),
    ]);
    const belowMin = new Set(volatile.belowMin.map((item) => item.productId));
    const grocyStatus = (productId: number): string => {
      if (volatile.expired.some((item) => item.productId === productId)) return 'expired';
      if (volatile.overdue.some((item) => item.productId === productId)) return 'overdue';
      if (volatile.dueSoon.some((item) => item.productId === productId)) return 'dueSoon';
      return belowMin.has(productId) ? 'belowMin' : 'ok';
    };
    for (const item of stock) {
      const derived = stockStatus(
        {
          nextDueDate: item.nextDueDate,
          dueType: item.product.dueType,
          belowMin: belowMin.has(item.productId),
        },
        today,
        DUE_SOON_DAYS,
      );
      expect({ product: item.product.name, status: derived }).toEqual({
        product: item.product.name,
        status: grocyStatus(item.productId),
      });
    }
  });

  it('GET /stock/products/{id} returns product details', async () => {
    const details = await value(client, getProductDetails(idOf('Greek yoghurt')));
    expect(details).toMatchObject({
      product: { name: 'Greek yoghurt' },
      stockAmount: 2,
      quantityUnitStock: { name: 'Pot' },
    });
  });

  it('GET /stock/products/{id}/entries returns entries with stock ids', async () => {
    const entries = await value(client, getProductEntries(idOf('Greek yoghurt')));
    expect(entries.reduce((sum, entry) => sum + entry.amount, 0)).toBe(2);
    expect(entries.every((entry) => /^[0-9a-f]+$/.test(entry.stockId))).toBe(true);
  });

  it('GET /stock/products/by-barcode/{barcode} finds a known barcode', async () => {
    const details = await value(client, getProductByBarcode('4008452011004'));
    expect(details.product.name).toBe('Milk');
  });

  it('GET /stock/products/by-barcode/{barcode} returns NotFound for an unknown barcode', async () => {
    const result = await client.request(getProductByBarcode('5201054017135'));
    expect(result).toMatchObject({ ok: false, error: { kind: 'NotFound' } });
  });

  it('GET /stock/products/{id} returns NotFound for an unknown product', async () => {
    const result = await client.request(getProductDetails(999_999));
    expect(result).toMatchObject({ ok: false, error: { kind: 'NotFound' } });
  });

  it('GET /stock/barcodes/external-lookup/{barcode} validates the plugin result', async () => {
    const result = await client.request(lookupExternalBarcode('5201054017135'));
    expect(result.ok).toBe(true);
  });

  it('GET /objects/stock_log pages newest first and filters by product', async () => {
    const all = await value(client, getStockLog({ limit: 3 }));
    expect(all).toHaveLength(3);
    expect(all.map((row) => row.id)).toEqual([...all.map((row) => row.id)].sort((a, b) => b - a));
    // Repeated contract runs leave undone bookings ahead of the seeded purchase.
    const productId = idOf('Greek yoghurt');
    const limit = 50;
    const yoghurt = [...(await value(client, getStockLog({ productId, limit })))];
    while (
      yoghurt.length > 0 &&
      yoghurt.length % limit === 0 &&
      !yoghurt.some((row) => row.type === 'purchase' && !row.undone)
    ) {
      const next = await value(client, getStockLog({ productId, limit, offset: yoghurt.length }));
      if (!next.length) break;
      expect(next[0]?.id).toBeLessThan(yoghurt[yoghurt.length - 1]?.id ?? 0);
      yoghurt.push(...next);
    }
    expect(yoghurt.every((row) => row.productId === idOf('Greek yoghurt'))).toBe(true);
    expect(yoghurt.some((row) => row.type === 'purchase' && !row.undone)).toBe(true);
  });
});
