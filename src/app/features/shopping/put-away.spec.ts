import { TestBed } from '@angular/core/testing';
import { type ApiResult } from '../../api/core/api-error';
import { Api } from '../../api/core/api.service';
import { type ProductDetails } from '../../api/grocy/stock.models';
import { CLOCK } from '../../core/clock/clock';
import { NOTIFIER, type Notification } from '../../core/notifications/notifier';
import { StockStore } from '../../core/stock/stock.store';
import { BookingNotices } from '../../core/transactions/booking-notices';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';
import { PutAway } from './put-away';
import { type ShoppingListRow, ShoppingListStore } from './shopping-list.store';

const unit = { id: 2, name: 'Pack', namePlural: 'Packs' };

function details(id: number, name: string, extra: Partial<ProductDetails> = {}): ProductDetails {
  const value: ProductDetails = {
    product: {
      id,
      name,
      productGroupId: null,
      locationId: 1,
      shoppingLocationId: null,
      quantityUnitStockId: 2,
      quantityUnitPurchaseId: 2,
      minStockAmount: 0,
      dueType: 'bestBefore',
      defaultDueDays: 5,
      defaultDueDaysAfterOpen: 0,
      quickConsumeAmount: 1,
      quickOpenAmount: 1,
      pictureFileName: null,
      active: true,
    },
    barcodes: [],
    stockAmount: 1,
    stockAmountOpened: 0,
    stockValue: 0,
    quantityUnitStock: unit,
    quantityUnitPurchase: unit,
    lastPrice: 1.99,
    lastShoppingLocationId: null,
    defaultShoppingLocationId: 9,
    nextDueDate: null,
    lastPurchased: null,
    lastUsed: null,
    locationName: 'Fridge',
    ...extra,
  };
  return value;
}

function row(id: number, productId: number | null, name: string | null, note: string | null) {
  return {
    id,
    productId,
    productName: name,
    note,
    amount: 2,
    listId: 3,
    done: true,
    productGroupId: null,
    productGroupName: null,
  } satisfies ShoppingListRow;
}

const milk = row(1, 7, 'Milk', null);
const eggs = row(2, 8, 'Eggs', null);
const stamps = row(3, null, null, 'Stamps');

function setup(book = vi.fn()) {
  const catalog = new Map([
    [7, details(7, 'Milk')],
    [8, details(8, 'Eggs', { lastPrice: null, defaultShoppingLocationId: null })],
  ]);
  const api = {
    request: vi.fn((request: { path: string }): Promise<ApiResult<unknown>> => {
      if (request.path === 'objects/shopping_locations')
        return Promise.resolve({ ok: true, value: [{ id: 9, name: 'Lidl' }] });
      const found = catalog.get(Number(request.path.split('/').at(-1)));
      const missing: ApiResult<unknown> = {
        ok: false,
        error: {
          kind: 'NotFound',
          message: 'Product not found',
          service: 'grocy',
          method: 'GET',
          path: request.path,
        },
      };
      return Promise.resolve(found ? { ok: true, value: found } : missing);
    }),
  };
  const list = {
    removeItem: vi.fn().mockResolvedValue(true),
    clearDone: vi.fn().mockResolvedValue(true),
    addProduct: vi.fn().mockResolvedValue(true),
    addNote: vi.fn().mockResolvedValue(true),
    lists: () => [{ id: 3, name: 'Weekly shop' }],
  };
  const undoTransaction = vi.fn().mockResolvedValue({ ok: true });
  const shown: Notification[] = [];
  TestBed.configureTestingModule({
    providers: [
      PutAway,
      { provide: Api, useValue: api },
      { provide: ShoppingListStore, useValue: list },
      { provide: TransactionCoordinator, useValue: { book, undoTransaction } },
      {
        provide: StockStore,
        useValue: { locations: () => new Map([[1, 'Fridge']]), currency: () => 'EUR' },
      },
      {
        provide: BookingNotices,
        useValue: { problem: (_: unknown, name: string) => `${name} was not saved.` },
      },
      { provide: NOTIFIER, useValue: { show: (n: Notification) => shown.push(n) } },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 14, 9) },
    ],
  });
  return { flow: TestBed.inject(PutAway), list, book, undoTransaction, shown };
}

function saved(transactionId: string) {
  return { status: 'saved', result: { transactionId, entries: [] } };
}

describe('PutAway', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('previews each done item with its location, price and store', async () => {
    const { flow } = setup();
    expect(await flow.load([milk, eggs, stamps])).toBe(true);
    expect(flow.rows().map(({ name, detail, amount }) => [name, detail, amount])).toEqual([
      ['Milk', 'To Fridge · €1.99 per Pack · Lidl', '2 Packs'],
      ['Eggs', 'To Fridge', '2 Packs'],
      ['Stamps', 'Note only, removed from the list', '×2'],
    ]);
    expect(flow.cta()).toBe('Purchase 2 products');
  });

  it('purchases every product with its defaults, then removes all rows', async () => {
    const book = vi.fn().mockResolvedValueOnce(saved('a')).mockResolvedValueOnce(saved('b'));
    const { flow, list, shown } = setup(book);
    await flow.load([milk, eggs, stamps]);
    expect(await flow.confirm()).toBe(true);
    const bodies = book.mock.calls.map(
      ([request]) =>
        (request as { command: { request: { body: { value: unknown } } } }).command.request.body
          .value,
    );
    expect(bodies).toEqual([
      expect.objectContaining({
        amount: 2,
        best_before_date: '2026-12-19',
        price: 1.99,
        location_id: 1,
        shopping_location_id: 9,
      }),
      expect.objectContaining({ amount: 2, location_id: 1 }),
    ]);
    expect(list.removeItem.mock.calls.map(([id]) => id as number)).toEqual([1, 2, 3]);
    expect(shown.at(-1)?.message).toBe('Purchased 2 products from Weekly shop');
  });

  it('stops at a failed purchase and retries from that row without booking twice', async () => {
    const book = vi
      .fn()
      .mockResolvedValueOnce(saved('a'))
      .mockResolvedValueOnce({ status: 'failed', error: {}, retryable: true })
      .mockResolvedValueOnce(saved('b'));
    const { flow, list } = setup(book);
    await flow.load([milk, eggs, stamps]);
    expect(await flow.confirm()).toBe(false);
    expect(flow.error()).toBe('Eggs was not saved.');
    expect(list.removeItem.mock.calls.map(([id]) => id as number)).toEqual([1]);

    expect(await flow.confirm()).toBe(true);
    expect(book).toHaveBeenCalledTimes(3);
    expect(list.removeItem.mock.calls.map(([id]) => id as number)).toEqual([1, 2, 3]);
  });

  it('does not book again when only the list removal failed', async () => {
    const book = vi.fn().mockResolvedValue(saved('a'));
    const { flow, list } = setup(book);
    list.removeItem.mockResolvedValueOnce(false);
    await flow.load([milk]);
    expect(await flow.confirm()).toBe(false);
    expect(flow.error()).toBe('Milk was booked but is still on the list. Try again.');
    expect(await flow.confirm()).toBe(true);
    expect(book).toHaveBeenCalledTimes(1);
  });

  it('undoes every purchase and puts the rows back on the list', async () => {
    const book = vi.fn().mockResolvedValueOnce(saved('a')).mockResolvedValueOnce(saved('b'));
    const { flow, list, shown, undoTransaction } = setup(book);
    await flow.load([milk, eggs, stamps]);
    await flow.confirm();
    shown.at(-1)?.undo?.();
    await vi.waitFor(() => {
      expect(shown.at(-1)?.message).toBe('Purchases undone');
    });
    expect(undoTransaction.mock.calls).toEqual([
      ['b', 8],
      ['a', 7],
    ]);
    expect(list.addProduct.mock.calls).toEqual([
      [8, 2],
      [7, 2],
    ]);
    expect(list.addNote).toHaveBeenCalledWith('Stamps');
  });

  it('only removes the done items when asked to', async () => {
    const { flow, list, book } = setup();
    await flow.load([milk, stamps]);
    expect(await flow.removeOnly()).toBe(true);
    expect(list.clearDone).toHaveBeenCalled();
    expect(book).not.toHaveBeenCalled();
  });

  it('reports products that cannot be loaded', async () => {
    const { flow } = setup();
    expect(await flow.load([row(4, 99, 'Gone', null)])).toBe(false);
    expect(flow.error()).toBe('Could not load the products from Grocy. Try again.');
  });

  it('removes only notes when no products are done', async () => {
    const { flow, list, shown } = setup();
    await flow.load([stamps]);
    expect(flow.cta()).toBe('Remove from the list');
    expect(await flow.confirm()).toBe(true);
    expect(list.removeItem).toHaveBeenCalledWith(3);
    expect(shown.at(-1)?.message).toBe('Removed the done items from the list');
  });
});
