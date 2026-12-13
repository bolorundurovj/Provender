import * as v from 'valibot';
import { type ApiRequest } from '../core/api-client';
import { type EntityDefinition } from './objects';

export const DEFAULT_SHOPPING_LIST = 1;

export interface ShoppingListItem {
  readonly id: number;
  readonly productId: number | null;
  readonly note: string | null;
  readonly amount: number;
  readonly listId: number;
  readonly done: boolean;
}

const itemSchema = v.pipe(
  v.object({
    id: v.number(),
    product_id: v.nullable(v.number()),
    note: v.nullable(v.string()),
    amount: v.number(),
    shopping_list_id: v.number(),
    done: v.picklist([0, 1]),
  }),
  v.transform((row): ShoppingListItem => ({
    id: row.id,
    productId: row.product_id,
    note: row.note,
    amount: row.amount,
    listId: row.shopping_list_id,
    done: row.done === 1,
  })),
);

export interface ShoppingListNoteInput {
  readonly note?: string;
  readonly amount?: number;
  readonly listId?: number;
  readonly productId?: number;
  readonly done?: boolean;
}

// Shopping list rows written through the generic objects API, used for free-text notes.
export const shoppingListRows: EntityDefinition<ShoppingListItem, ShoppingListNoteInput> = {
  name: 'shopping_list',
  schema: itemSchema,
  toFields: (input) => ({
    note: input.note,
    amount: input.amount,
    shopping_list_id: input.listId,
    product_id: input.productId,
    done: input.done === undefined ? undefined : input.done ? 1 : 0,
  }),
  fieldOfColumn: {
    note: 'note',
    amount: 'amount',
    shopping_list_id: 'listId',
    product_id: 'productId',
    done: 'done',
  },
};

export function shoppingListItems(
  listId = DEFAULT_SHOPPING_LIST,
): ApiRequest<readonly ShoppingListItem[]> {
  return {
    service: 'grocy',
    method: 'GET',
    path: 'objects/shopping_list',
    query: { 'query[]': [`shopping_list_id=${String(listId)}`] },
    schema: v.array(itemSchema),
  };
}

export function addProductToShoppingList(
  productId: number,
  amount: number,
  listId = DEFAULT_SHOPPING_LIST,
): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'POST',
    path: 'stock/shoppinglist/add-product',
    body: {
      type: 'json',
      value: { product_id: productId, list_id: listId, product_amount: amount },
    },
    schema: v.null(),
  };
}

export function removeProductFromShoppingList(
  productId: number,
  amount: number,
  listId = DEFAULT_SHOPPING_LIST,
): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'POST',
    path: 'stock/shoppinglist/remove-product',
    body: {
      type: 'json',
      value: { product_id: productId, list_id: listId, product_amount: amount },
    },
    schema: v.null(),
  };
}

export function addMissingProductsToShoppingList(listId = DEFAULT_SHOPPING_LIST): ApiRequest<null> {
  return shoppingListAction('add-missing-products', { list_id: listId });
}

export function addOverdueProductsToShoppingList(listId = DEFAULT_SHOPPING_LIST): ApiRequest<null> {
  return shoppingListAction('add-overdue-products', { list_id: listId });
}

export function clearShoppingList(
  listId = DEFAULT_SHOPPING_LIST,
  doneOnly = false,
): ApiRequest<null> {
  return shoppingListAction('clear', { list_id: listId, done_only: doneOnly });
}

function shoppingListAction(
  action: 'add-missing-products' | 'add-overdue-products' | 'clear',
  body: Readonly<Record<string, number | boolean>>,
): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'POST',
    path: `stock/shoppinglist/${action}`,
    body: { type: 'json', value: body },
    schema: v.null(),
  };
}
