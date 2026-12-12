import * as v from 'valibot';
import created from '../../../../test/fixtures/grocy/4.7.1/object-create.json';
import deleted from '../../../../test/fixtures/grocy/4.7.1/object-delete.json';
import duplicateName from '../../../../test/fixtures/grocy/4.7.1/error-duplicate-name.json';
import gotObject from '../../../../test/fixtures/grocy/4.7.1/object-get.json';
import missingRequired from '../../../../test/fixtures/grocy/4.7.1/error-product-missing-required.json';
import unknownColumn from '../../../../test/fixtures/grocy/4.7.1/error-unknown-column.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import barcodesFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-barcodes.json';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import productsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import conversionsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-unit-conversions.json';
import unitsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import listsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-lists.json';
import storesFixture from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-locations.json';
import restricted from '../../../../test/fixtures/grocy/4.7.1/restricted-create-object.json';
import updated from '../../../../test/fixtures/grocy/4.7.1/object-update.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { ApiClient } from '../core/api-client';
import { type ApiError } from '../core/api-error';
import {
  locations,
  productBarcodes,
  productGroups,
  products,
  quantityUnitConversions,
  quantityUnits,
  shoppingLists,
  stores,
} from './master-data';
import {
  createObject,
  deleteObject,
  fieldErrorFrom,
  getObject,
  listObjects,
  updateObject,
} from './objects';

function client(http: FakeHttpPort): ApiClient {
  return new ApiClient(http, {
    current: () => Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
  });
}

async function errorFrom(fixture: Parameters<typeof recordedOutcome>[0]): Promise<ApiError> {
  const http = new FakeHttpPort().respond(recordedOutcome(fixture));
  const result = await client(http).request(createObject(productGroups, { name: 'Dairy' }));
  if (result.ok) {
    throw new Error('Expected an error');
  }
  return result.error;
}

describe('master data entities', () => {
  it.each([
    ['product groups', productGroups, groupsFixture, { id: 1, name: 'Dairy', active: true }],
    ['stores', stores, storesFixture, { id: 1, name: 'Supermarket' }],
    ['locations', locations, locationsFixture, { id: 2, name: 'Fridge', isFreezer: false }],
    ['quantity units', quantityUnits, unitsFixture, { name: 'Piece', namePlural: 'Pieces' }],
    ['shopping lists', shoppingLists, listsFixture, { id: 1, name: 'Shopping list' }],
    [
      'quantity unit conversions',
      quantityUnitConversions,
      conversionsFixture,
      { fromUnitId: 3, toUnitId: 2, factor: 6, productId: null },
    ],
    [
      'product barcodes',
      productBarcodes,
      barcodesFixture,
      { productId: 1, barcode: '4008452011004', quantityUnitId: 3, amount: null },
    ],
    [
      'products',
      products,
      productsFixture,
      { id: 1, name: 'Milk', dueType: 'expiration', locationId: 2, storeId: 1, active: true },
    ],
  ] as const)('maps recorded %s', (_name, entity, fixture, first) => {
    const schema: v.GenericSchema<unknown, unknown> = entity.schema;
    const rows = v.parse(v.array(schema), fixture.response.body);
    expect(rows[0]).toMatchObject(first);
  });

  it('finds the freezer among recorded locations', () => {
    const rows = v.parse(listObjects(locations).schema, locationsFixture.response.body);
    expect(rows.find((row) => row.isFreezer)?.name).toBe('Freezer');
  });

  it('maps a single object read', () => {
    expect(v.parse(getObject(productGroups, 4).schema, gotObject.response.body)).toEqual({
      id: 4,
      name: 'Probe group',
      description: null,
      active: true,
    });
    expect(getObject(productGroups, 4).path).toBe('objects/product_groups/4');
  });
});

describe('object requests', () => {
  it('lists with filters, order and limit', () => {
    expect(
      listObjects(products, { where: { name: 'Milk', active: 1 }, order: 'name', limit: 5 }),
    ).toMatchObject({
      method: 'GET',
      path: 'objects/products',
      query: { 'query[]': ['name=Milk', 'active=1'], order: 'name', limit: 5 },
    });
    expect(listObjects(products).query).toEqual({});
  });

  it('creates with only the given fields and returns the new id', async () => {
    const request = createObject(locations, { name: 'Cellar', isFreezer: true });
    expect(request.body).toEqual({ type: 'json', value: { name: 'Cellar', is_freezer: 1 } });
    const http = new FakeHttpPort().respond(recordedOutcome(created));
    expect(await client(http).request(request)).toEqual({ ok: true, value: 4 });
  });

  it('rejects a create response without a usable id', () => {
    const schema = createObject(productGroups, { name: 'x' }).schema;
    expect(v.safeParse(schema, { created_object_id: 'abc' }).success).toBe(false);
    expect(v.safeParse(schema, { created_object_id: '0' }).success).toBe(false);
    expect(v.parse(schema, { created_object_id: 12 })).toBe(12);
  });

  it('updates and deletes', async () => {
    const update = updateObject(quantityUnits, 2, { namePlural: 'Pieces' });
    expect(update).toMatchObject({
      method: 'PUT',
      path: 'objects/quantity_units/2',
      body: { value: { name_plural: 'Pieces' } },
    });
    const remove = deleteObject(shoppingLists, 2);
    expect(remove).toMatchObject({ method: 'DELETE', path: 'objects/shopping_lists/2' });
    const http = new FakeHttpPort().respond(recordedOutcome(updated), recordedOutcome(deleted));
    expect(await client(http).request(update)).toEqual({ ok: true, value: null });
    expect(await client(http).request(remove)).toEqual({ ok: true, value: null });
  });

  it('fills the unit fields Grocy requires when creating a product', () => {
    expect(
      createObject(products, {
        name: 'Oat drink',
        locationId: 2,
        quantityUnitStockId: 3,
        dueType: 'expiration',
        defaultDueDays: 7,
      }).body,
    ).toEqual({
      type: 'json',
      value: {
        name: 'Oat drink',
        location_id: 2,
        qu_id_stock: 3,
        qu_id_purchase: 3,
        qu_id_consume: 3,
        qu_id_price: 3,
        due_type: 2,
        default_best_before_days: 7,
      },
    });
  });

  it('maps the remaining entity inputs to Grocy fields', () => {
    expect(createObject(stores, { name: 'Market', description: 'Saturdays' }).body?.value).toEqual({
      name: 'Market',
      description: 'Saturdays',
    });
    expect(
      createObject(quantityUnitConversions, { fromUnitId: 3, toUnitId: 2, factor: 6, productId: 1 })
        .body?.value,
    ).toEqual({ from_qu_id: 3, to_qu_id: 2, factor: 6, product_id: 1 });
    expect(
      createObject(productBarcodes, {
        productId: 1,
        barcode: '123',
        quantityUnitId: 3,
        amount: 6,
        storeId: 1,
        note: 'x',
      }).body?.value,
    ).toEqual({
      product_id: 1,
      barcode: '123',
      qu_id: 3,
      amount: 6,
      shopping_location_id: 1,
      note: 'x',
    });
    expect(createObject(shoppingLists, { name: 'Party' }).body?.value).toEqual({ name: 'Party' });
    expect(updateObject(locations, 2, { isFreezer: false }).body?.value).toEqual({ is_freezer: 0 });
    expect(updateObject(locations, 2, { name: 'Larder' }).body?.value).toEqual({ name: 'Larder' });
  });
});

describe('fieldErrorFrom', () => {
  it('maps a duplicate name to a field error', async () => {
    expect(fieldErrorFrom(productGroups, await errorFrom(duplicateName))).toEqual({
      field: 'name',
      reason: 'duplicate',
      message:
        'SQLSTATE[23000]: Integrity constraint violation: 19 UNIQUE constraint failed: product_groups.name',
    });
  });

  it('maps a missing required column to a field error', async () => {
    expect(fieldErrorFrom(products, await errorFrom(missingRequired))).toMatchObject({
      field: 'locationId',
      reason: 'required',
    });
  });

  it('returns null for other entities, unmapped columns and other errors', async () => {
    expect(fieldErrorFrom(locations, await errorFrom(duplicateName))).toBeNull();
    expect(fieldErrorFrom(productGroups, await errorFrom(unknownColumn))).toBeNull();
    expect(fieldErrorFrom(productGroups, await errorFrom(restricted))).toBeNull();
    const unmapped = await errorFrom(missingRequired);
    expect(
      fieldErrorFrom(products, {
        ...unmapped,
        kind: 'Validation',
        message: 'NOT NULL constraint failed: products.calories',
      }),
    ).toBeNull();
  });
});
