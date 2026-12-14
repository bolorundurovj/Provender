import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { type ApiResult } from '../../api/core/api-error';
import { Api } from '../../api/core/api.service';
import { type ProductRecord } from '../../api/grocy/master-data';
import { type ShoppingListItem } from '../../api/grocy/shopping-list';
import { SHOPPING_LIST_POLL_MS, ShoppingListStore } from './shopping-list.store';

const item: ShoppingListItem = {
  id: 1,
  productId: 7,
  note: null,
  amount: 2,
  listId: 3,
  done: false,
};
const product: ProductRecord = {
  id: 7,
  name: 'Milk',
  productGroupId: 4,
  locationId: 1,
  quantityUnitStockId: 2,
  quantityUnitPurchaseId: 2,
  minStockAmount: 0,
  dueType: 'bestBefore',
  defaultDueDays: 0,
  defaultDueDaysAfterOpen: 0,
  defaultDueDaysAfterFreezing: 0,
  quickConsumeAmount: 1,
  description: null,
  storeId: null,
  parentProductId: null,
  active: true,
};

function setup(
  rows: readonly ShoppingListItem[] = [item],
  groups = [{ id: 4, name: 'Dairy', description: null, active: true }],
) {
  let remoteRows = rows;
  const api = {
    request: vi.fn((request: { path: string }): Promise<ApiResult<unknown>> => {
      const value =
        request.path === 'objects/products'
          ? [product]
          : request.path === 'objects/product_groups'
            ? groups
            : request.path === 'objects/shopping_lists'
              ? [{ id: 3, name: 'Shop', description: null }]
              : remoteRows;
      return Promise.resolve({ ok: true, value });
    }),
  };
  TestBed.configureTestingModule({
    providers: [ShoppingListStore, { provide: Api, useValue: api as unknown as Api }],
  });
  return {
    store: TestBed.inject(ShoppingListStore),
    api,
    setRows: (next: readonly ShoppingListItem[]) => {
      remoteRows = next;
    },
  };
}

describe('ShoppingListStore', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('loads lists and groups active items while separating done items and notes', async () => {
    const done = { ...item, id: 2, done: true };
    const note = { ...item, id: 3, productId: null, note: 'Olive oil' };
    const { store } = setup([item, done, note, { ...item, id: 4, listId: 5 }]);
    await store.loadLists();
    await store.openList(3);
    expect(store.lists()).toHaveLength(1);
    expect(store.counts()).toEqual(
      new Map([
        [3, 2],
        [5, 1],
      ]),
    );
    expect(store.groupedItems()).toEqual([
      { name: 'Dairy', items: [expect.objectContaining({ productName: 'Milk' })] },
      { name: 'Other', items: [expect.objectContaining({ productName: null, note: 'Olive oil' })] },
    ]);
    expect(store.doneItems().map((row) => row.id)).toEqual([2]);
    store.stopPolling();
    expect(store.currentListId()).toBeNull();
  });

  it('polls while the list is open and visible, then stops when closed', async () => {
    vi.useFakeTimers();
    const { store, api } = setup();
    await store.refresh();
    expect(api.request).not.toHaveBeenCalled();
    await store.openList(3);
    const count = api.request.mock.calls.length;
    await vi.advanceTimersByTimeAsync(SHOPPING_LIST_POLL_MS);
    expect(api.request.mock.calls.length).toBeGreaterThan(count);
    store.stopPolling();
    const stopped = api.request.mock.calls.length;
    await vi.advanceTimersByTimeAsync(SHOPPING_LIST_POLL_MS * 2);
    expect(api.request.mock.calls.length).toBe(stopped);
  });

  it('uses the Other group when Grocy has no matching product group', async () => {
    const { store } = setup([item], []);
    await store.openList(3);
    expect(store.groupedItems()[0]?.name).toBe('Other');
    store.stopPolling();
  });

  it('keeps shopping rows usable when product and group lookups fail', async () => {
    const { store, api } = setup();
    api.request.mockImplementation((request) => {
      if (request.path === 'objects/products' || request.path === 'objects/product_groups') {
        return Promise.resolve(networkFailure(request.path));
      }
      return Promise.resolve({
        ok: true,
        value: request.path === 'objects/shopping_list' ? [item] : [],
      });
    });
    await store.openList(3);
    expect(store.items()[0]).toMatchObject({ productName: null, productGroupName: null });
    store.stopPolling();
  });

  it('preserves a pending local edit over refresh and keeps the confirmed remote value', async () => {
    const { store, api, setRows } = setup();
    await store.openList(3);
    let finishUpdate: ((result: ApiResult<unknown>) => void) | undefined;
    api.request.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishUpdate = resolve;
        }),
    );
    const edit = store.setDone(item, true);
    await Promise.resolve();
    await store.refresh();
    expect(store.items()[0]?.done).toBe(true);
    setRows([{ ...item, done: true }]);
    finishUpdate?.({ ok: true, value: null });
    await edit;
    expect(store.items()[0]?.done).toBe(true);
    store.stopPolling();
  });

  it('retains the item and reports an error when refreshing fails', async () => {
    const { store, api } = setup();
    await store.openList(3);
    api.request.mockResolvedValueOnce(networkFailure('objects/shopping_list'));
    await store.refresh();
    expect(store.error()?.kind).toBe('Network');
    expect(store.items()).toHaveLength(1);
    store.stopPolling();
  });

  it('reverts a failed optimistic done edit', async () => {
    const { store, api } = setup([item, { ...item, id: 2 }]);
    await store.openList(3);
    api.request.mockResolvedValueOnce(networkFailure('objects/shopping_list/1'));
    expect(await store.setDone(item, true)).toBe(false);
    expect(store.items()[0]?.done).toBe(false);
    expect(store.error()?.kind).toBe('Network');
    store.stopPolling();
  });

  it('reports list loading errors and pauses polling while hidden', async () => {
    vi.useFakeTimers();
    const { store, api } = setup();
    api.request.mockResolvedValueOnce(networkFailure('objects/shopping_lists'));
    await store.loadLists();
    expect(store.error()?.kind).toBe('Network');

    const document = TestBed.inject(DOCUMENT);
    const descriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    await store.openList(3);
    const hiddenCount = api.request.mock.calls.length;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(SHOPPING_LIST_POLL_MS * 2);
    expect(api.request.mock.calls.length).toBe(hiddenCount);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(api.request.mock.calls.length).toBeGreaterThan(hiddenCount);
    store.stopPolling();
    if (descriptor) Object.defineProperty(document, 'visibilityState', descriptor);
  });
});

function networkFailure(path: string): ApiResult<unknown> {
  return {
    ok: false,
    error: { kind: 'Network', service: 'grocy', method: 'GET', path },
  };
}
