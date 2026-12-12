import { beforeAll, describe, expect, it } from 'vitest';
import type { ApiClient, ApiRequest } from '../../src/app/api/core/api-client';
import {
  locations,
  productBarcodes,
  productGroups,
  products,
  quantityUnitConversions,
  quantityUnits,
  shoppingLists,
  stores,
} from '../../src/app/api/grocy/master-data';
import {
  createObject,
  deleteObject,
  type EntityDefinition,
  fieldErrorFrom,
  getObject,
  listObjects,
  updateObject,
} from '../../src/app/api/grocy/objects';
import { getSystemInfo } from '../../src/app/api/grocy/system';
import {
  getCurrentUser,
  getDueSoonDays,
  getUserSettings,
  setDueSoonDays,
} from '../../src/app/api/grocy/user';
import { testClient } from '../support/testenv';

async function value<T>(client: ApiClient, request: ApiRequest<T>): Promise<T> {
  const result = await client.request(request);
  if (!result.ok) {
    throw new Error(`${result.error.kind} for ${request.method} ${request.path}`);
  }
  return result.value;
}

const RUN = Date.now().toString(36);

describe('master data, user and system contracts against the test Grocy', () => {
  let client: ApiClient;
  let fridge: number;
  let piece: number;
  let pack: number;

  beforeAll(async () => {
    client = testClient();
    const allLocations = await value(client, listObjects(locations));
    const units = await value(client, listObjects(quantityUnits));
    const find = (rows: readonly { name: string; id: number }[], name: string): number => {
      const row = rows.find((entry) => entry.name === name);
      if (!row) {
        throw new Error(`Seeded ${name} is missing; run npm run testenv:reset`);
      }
      return row.id;
    };
    fridge = find(allLocations, 'Fridge');
    piece = find(units, 'Piece');
    pack = find(units, 'Pack');
  });

  async function crud<M extends { id: number }, I>(
    entity: EntityDefinition<M, I>,
    input: NoInfer<I>,
    change: NoInfer<Partial<I>>,
    expectAfterChange: NoInfer<Partial<M>>,
  ): Promise<void> {
    const id = await value(client, createObject(entity, input));
    expect(id).toBeGreaterThan(0);
    expect((await value(client, getObject(entity, id))).id).toBe(id);
    await value(client, updateObject(entity, id, change));
    expect(await value(client, getObject(entity, id))).toMatchObject(expectAfterChange);
    await value(client, deleteObject(entity, id));
    expect(await client.request(getObject(entity, id))).toMatchObject({
      ok: false,
      error: { kind: 'NotFound' },
    });
  }

  it('product groups', () =>
    crud(
      productGroups,
      { name: `Group ${RUN}` },
      { name: `Group ${RUN} b` },
      { name: `Group ${RUN} b` },
    ));

  it('locations', () =>
    crud(
      locations,
      { name: `Cellar ${RUN}`, isFreezer: false },
      { isFreezer: true },
      { isFreezer: true },
    ));

  it('stores', () =>
    crud(
      stores,
      { name: `Market ${RUN}` },
      { description: 'Saturdays' },
      { description: 'Saturdays' },
    ));

  it('quantity units', () =>
    crud(
      quantityUnits,
      { name: `Jar ${RUN}`, namePlural: `Jars ${RUN}` },
      { namePlural: `Jarz ${RUN}` },
      { namePlural: `Jarz ${RUN}` },
    ));

  it('shopping lists', () =>
    crud(
      shoppingLists,
      { name: `Party ${RUN}` },
      { name: `Party ${RUN} b` },
      { name: `Party ${RUN} b` },
    ));

  it('products, product barcodes and quantity unit conversions', async () => {
    const productId = await value(
      client,
      createObject(products, {
        name: `Oat drink ${RUN}`,
        locationId: fridge,
        quantityUnitStockId: pack,
        dueType: 'expiration',
        defaultDueDays: 7,
      }),
    );
    try {
      expect(await value(client, getObject(products, productId))).toMatchObject({
        name: `Oat drink ${RUN}`,
        locationId: fridge,
        quantityUnitStockId: pack,
        quantityUnitPurchaseId: pack,
        dueType: 'expiration',
        defaultDueDays: 7,
      });
      await crud(
        productBarcodes,
        { productId, barcode: `99${RUN}` },
        { note: 'shelf label' },
        { note: 'shelf label', productId },
      );
      await crud(
        quantityUnitConversions,
        { fromUnitId: pack, toUnitId: piece, factor: 12, productId },
        { factor: 10 },
        { factor: 10, productId },
      );
      await value(client, updateObject(products, productId, { minStockAmount: 2 }));
      expect((await value(client, getObject(products, productId))).minStockAmount).toBe(2);
    } finally {
      await value(client, deleteObject(products, productId));
    }
  });

  it('maps a duplicate name to a typed field error', async () => {
    const result = await client.request(createObject(productGroups, { name: 'Dairy' }));
    if (result.ok) {
      throw new Error('Grocy accepted a duplicate product group');
    }
    expect(fieldErrorFrom(productGroups, result.error)).toMatchObject({
      field: 'name',
      reason: 'duplicate',
    });
  });

  it('maps a duplicate barcode to a typed field error', async () => {
    const [existing] = await value(client, listObjects(productBarcodes, { limit: 1 }));
    if (!existing) {
      throw new Error('No seeded barcode');
    }
    const result = await client.request(
      createObject(productBarcodes, { productId: existing.productId, barcode: existing.barcode }),
    );
    expect(result.ok ? null : fieldErrorFrom(productBarcodes, result.error)).toMatchObject({
      field: 'barcode',
      reason: 'duplicate',
    });
  });

  it('reads system info, the current user and settings, and writes due soon days', async () => {
    expect((await value(client, getSystemInfo())).version).toBe('4.7.1');
    expect(await value(client, getCurrentUser())).toMatchObject({ username: 'admin' });
    const settings = await value(client, getUserSettings());
    const original = settings.dueSoonDays;
    await value(client, setDueSoonDays(original + 2));
    try {
      expect(await value(client, getDueSoonDays())).toBe(original + 2);
      expect((await value(client, getUserSettings())).dueSoonDays).toBe(original + 2);
    } finally {
      await value(client, setDueSoonDays(original));
    }
    expect(await value(client, getDueSoonDays())).toBe(original);
  });
});
