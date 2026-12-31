import addFixture from '../../../../test/fixtures/grocy/4.7.1/shoppinglist-add-product.json';
import removeFixture from '../../../../test/fixtures/grocy/4.7.1/shoppinglist-remove-product.json';
import restrictedAdd from '../../../../test/fixtures/grocy/4.7.1/restricted-shoppinglist-add.json';
import afterAdd from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-list-after-add.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { ApiClient } from '../core/api-client';
import {
  addMissingProductsToShoppingList,
  addOverdueProductsToShoppingList,
  addProductToShoppingList,
  clearShoppingList,
  removeProductFromShoppingList,
  shoppingListItems,
  shoppingListRows,
} from './shopping-list';

function client(http: FakeHttpPort): ApiClient {
  return new ApiClient(http, {
    current: () => Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
  });
}

describe('shopping list contracts', () => {
  it('reads the items of one list', async () => {
    const http = new FakeHttpPort().respond(recordedOutcome(afterAdd));
    const result = await client(http).request(shoppingListItems());
    expect(http.requests[0]?.url).toBe(
      '/api/objects/shopping_list?query%5B%5D=shopping_list_id%3D1',
    );
    expect(result.ok && result.value).toEqual([
      { id: 1, productId: 6, note: null, amount: 1, listId: 1, done: false },
      { id: 2, productId: 5, note: null, amount: 1, listId: 1, done: false },
    ]);
  });

  it('adds and removes a product with the recorded request bodies', async () => {
    const http = new FakeHttpPort().respond(
      recordedOutcome(addFixture),
      recordedOutcome(removeFixture),
    );
    const api = client(http);
    expect(await api.request(addProductToShoppingList(5, 1))).toEqual({ ok: true, value: null });
    expect(await api.request(removeProductFromShoppingList(5, 1))).toEqual({
      ok: true,
      value: null,
    });
    expect(http.requests.map((request) => [request.url, request.body])).toEqual([
      ['/api/stock/shoppinglist/add-product', { type: 'json', value: addFixture.request.body }],
      [
        '/api/stock/shoppinglist/remove-product',
        { type: 'json', value: removeFixture.request.body },
      ],
    ]);
  });

  it('reports the missing permission when adding is not allowed', async () => {
    const http = new FakeHttpPort().respond(recordedOutcome(restrictedAdd));
    const result = await client(http).request(addProductToShoppingList(5, 1));
    expect(result).toMatchObject({
      ok: false,
      error: { kind: 'Forbidden', message: 'Permission missing: SHOPPINGLIST_ITEMS_ADD' },
    });
  });

  it('maps done to Grocy 0 and 1 and leaves it out when untouched', () => {
    expect(shoppingListRows.toFields({ done: true })['done']).toBe(1);
    expect(shoppingListRows.toFields({ done: false })['done']).toBe(0);
    expect(
      JSON.parse(JSON.stringify(shoppingListRows.toFields({ note: 'milk' }))),
    ).not.toHaveProperty('done');
  });

  it('sends the list actions with their default list', () => {
    const missing = addMissingProductsToShoppingList();
    expect(missing.service).toBe('grocy');
    expect(missing.method).toBe('POST');
    expect(missing.path).toBe('stock/shoppinglist/add-missing-products');
    expect(missing.body).toEqual({ type: 'json', value: { list_id: 1 } });

    expect(addOverdueProductsToShoppingList()).toMatchObject({
      path: 'stock/shoppinglist/add-overdue-products',
      body: { type: 'json', value: { list_id: 1 } },
    });
    expect(clearShoppingList()).toMatchObject({
      path: 'stock/shoppinglist/clear',
      body: { type: 'json', value: { list_id: 1, done_only: false } },
    });
    expect(clearShoppingList(3, true)).toMatchObject({
      body: { type: 'json', value: { list_id: 3, done_only: true } },
    });
  });
});
