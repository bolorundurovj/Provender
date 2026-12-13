import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiClient, ApiRequest } from '../../src/app/api/core/api-client';
import {
  type ShoppingListItem,
  addMissingProductsToShoppingList,
  addOverdueProductsToShoppingList,
  addProductToShoppingList,
  clearShoppingList,
  removeProductFromShoppingList,
  shoppingListItems,
} from '../../src/app/api/grocy/shopping-list';
import { shoppingLists } from '../../src/app/api/grocy/master-data';
import { createObject, deleteObject, listObjects } from '../../src/app/api/grocy/objects';
import { getStock } from '../../src/app/api/grocy/stock';
import { testClient } from '../support/testenv';

async function value<T>(client: ApiClient, request: ApiRequest<T>): Promise<T> {
  const result = await client.request(request);
  if (!result.ok) {
    throw new Error(`${result.error.kind} for ${request.method} ${request.path}`);
  }
  return result.value;
}

describe('shopping list contracts against the disposable test Grocy', () => {
  let client: ApiClient;
  let listId: number;
  let productId: number;

  beforeAll(async () => {
    client = testClient();
    const lists = await value(client, listObjects(shoppingLists));
    if (lists.length === 0)
      throw new Error('Seeded shopping list is missing; run npm run testenv:reset');
    const stock = await value(client, getStock());
    const firstStockItem = stock[0];
    if (!firstStockItem) throw new Error('Seeded stock is missing; run npm run testenv:reset');
    productId = firstStockItem.productId;
    listId = await value(
      client,
      createObject(shoppingLists, { name: `Contract ${String(Date.now())}` }),
    );
  });

  afterAll(async () => {
    if (listId) await value(client, clearShoppingList(listId));
    if (listId) await value(client, deleteObject(shoppingLists, listId));
  });

  it('adds and reads a product from a non-default list, then removes it', async () => {
    await value(client, addProductToShoppingList(productId, 1, listId));
    const items: readonly ShoppingListItem[] = await value(client, shoppingListItems(listId));
    expect(items).toContainEqual(expect.objectContaining({ productId, listId, done: false }));
    await value(client, removeProductFromShoppingList(productId, 1, listId));
    expect(await value(client, shoppingListItems(listId))).toEqual([]);
  });

  it('adds missing and overdue products and clears the list', async () => {
    await expect(value(client, addMissingProductsToShoppingList(listId))).resolves.toBeNull();
    await expect(value(client, addOverdueProductsToShoppingList(listId))).resolves.toBeNull();
    await expect(value(client, clearShoppingList(listId))).resolves.toBeNull();
  });

  it('clears done items without changing the list definition', async () => {
    await expect(value(client, clearShoppingList(listId, true))).resolves.toBeNull();
    expect(
      (await value(client, listObjects(shoppingLists))).some((list) => list.id === listId),
    ).toBe(true);
  });
});
