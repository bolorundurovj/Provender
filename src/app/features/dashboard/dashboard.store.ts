import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../../api/core/api.service';
import { type ProductRecord, products } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import {
  addProductToShoppingList,
  removeProductFromShoppingList,
  shoppingListItems,
} from '../../api/grocy/shopping-list';
import { type ApiError } from '../../api/core/api-error';
import { Connectivity } from '../../core/connectivity/connectivity.service';
import { CLOCK, localIsoDate } from '../../core/clock/clock';
import { NOTIFIER } from '../../core/notifications/notifier';
import { formatAmount, relativeDue } from '../../core/stock/format';
import { type JournalEntry, JournalReader } from '../../core/stock/journal';
import {
  type AttentionStatus,
  type StatusFilter,
  type StockRow,
} from '../../core/stock/stock-selectors';
import { StockStore } from '../../core/stock/stock.store';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';
import { type StatusRow, statusRows } from './status-list';

export type ListAddState =
  { readonly status: 'pending' } | { readonly status: 'failed'; readonly reason: string };

export interface BulkResult {
  readonly added: number;
  readonly failed: number;
}

export function errorReason(error: ApiError): string {
  return ('message' in error ? error.message : null) ?? error.kind;
}

const JOURNAL_ROWS = 3;
const PREVIEW_ITEMS = 6;

export interface StatusCard {
  readonly status: AttentionStatus;
  readonly label: string;
  readonly count: number;
  readonly noun: string;
  readonly names: string;
}

export interface ShoppingSummary {
  readonly pending: number;
  readonly done: number;
  readonly preview: readonly string[];
}

const LABELS: Readonly<Record<AttentionStatus, string>> = {
  expired: 'Expired',
  overdue: 'Overdue',
  dueSoon: 'Due soon',
  belowMin: 'Below min. stock',
};

export function namesText(names: readonly string[]): string {
  if (names.length === 0) {
    return 'None';
  }
  const shown = names.slice(0, 2).join(', ');
  return names.length > 2 ? `${shown} and ${String(names.length - 2)} more` : shown;
}

@Injectable()
export class DashboardStore {
  readonly stock = inject(StockStore);
  private readonly api = inject(Api);
  private readonly journalReader = inject(JournalReader);
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly notifier = inject(NOTIFIER);
  private readonly now = inject(CLOCK);
  private readonly router = inject(Router);
  private readonly journalState = signal<readonly JournalEntry[]>([]);
  private readonly shoppingState = signal<ShoppingSummary | null>(null);
  private readonly productsState = signal<ReadonlyMap<number, ProductRecord>>(new Map());
  private readonly listedState = signal<ReadonlySet<number>>(new Set());
  private readonly listAddState = signal<ReadonlyMap<number, ListAddState>>(new Map());
  private readonly connectivity = inject(Connectivity);

  readonly journal = this.journalState.asReadonly();
  readonly shopping = this.shoppingState.asReadonly();
  readonly products = this.productsState.asReadonly();
  readonly listed = this.listedState.asReadonly();
  readonly listAdds = this.listAddState.asReadonly();
  readonly online = computed(() => this.connectivity.online());

  readonly cards = computed<readonly StatusCard[]>(() => {
    const volatile = this.stock.volatile();
    const named = (list: readonly { product: { name: string } }[] | undefined): string[] =>
      (list ?? []).map((item) => item.product.name);
    const lists: Readonly<Record<AttentionStatus, string[]>> = {
      expired: named(volatile?.expired),
      overdue: named(volatile?.overdue),
      dueSoon: named(volatile?.dueSoon),
      belowMin: (volatile?.belowMin ?? []).map((item) => item.name),
    };
    return (['expired', 'overdue', 'dueSoon', 'belowMin'] as const).map((status) => ({
      status,
      label: LABELS[status],
      count: lists[status].length,
      noun: lists[status].length === 1 ? 'product' : 'products',
      names: namesText(lists[status]),
    }));
  });

  readonly attention = computed<readonly StockRow[]>(() =>
    this.stock
      .rows()
      .filter(
        (row) => row.status === 'expired' || row.status === 'overdue' || row.status === 'dueSoon',
      )
      .sort((a, b) => (a.item.nextDueDate ?? '').localeCompare(b.item.nextDueDate ?? '')),
  );

  constructor() {
    const stop = this.coordinator.onChange(() => {
      void this.loadJournal();
    });
    inject(DestroyRef).onDestroy(stop);
  }

  async load(): Promise<void> {
    await this.stock.refresh();
    await Promise.all([this.loadJournal(), this.loadShopping()]);
  }

  async openStock(status: StatusFilter | null): Promise<void> {
    this.stock.filters.set({ text: '', status, locationId: null });
    await this.router.navigateByUrl('/stock');
  }

  statusDetail(row: StockRow): string | null {
    return relativeDue(row.item.nextDueDate, localIsoDate(this.now())) || null;
  }

  async undo(entry: JournalEntry): Promise<void> {
    const result = await this.coordinator.undoTransaction(entry.transactionId, entry.productId);
    if (!result.ok) {
      this.notifier.show({ message: `Undo failed: ${errorReason(result.error)}` });
    }
  }

  rowsFor(status: AttentionStatus): readonly StatusRow[] {
    return statusRows(status, {
      rows: this.stock.rows(),
      belowMin: this.stock.volatile()?.belowMin ?? [],
      products: this.productsState(),
      units: this.stock.units(),
      locations: this.stock.locations(),
      listed: this.listedState(),
      now: this.now(),
    });
  }

  async addToList(row: StatusRow): Promise<void> {
    if (!(await this.add(row))) {
      return;
    }
    const product = this.productsState().get(row.productId);
    const unit = product ? this.stock.units().get(product.quantityUnitStockId) : undefined;
    this.notifier.show({
      message: `Added ${formatAmount(row.missingAmount, unit)} of ${row.name} to the shopping list`,
      undo: () => void this.removeFromList([row]),
    });
    await this.loadShopping();
  }

  async addAllMissing(rows: readonly StatusRow[]): Promise<BulkResult> {
    const added: StatusRow[] = [];
    let failed = 0;
    for (const row of rows.filter((candidate) => !candidate.onList)) {
      if (this.listAddState().get(row.productId)?.status === 'pending') {
        continue;
      }
      if (await this.add(row)) {
        added.push(row);
      } else {
        failed += 1;
      }
    }
    if (added.length > 0) {
      this.notifier.show({
        message: `Added ${String(added.length)} ${added.length === 1 ? 'product' : 'products'} to the shopping list${
          failed > 0 ? `, ${String(failed)} not added` : ''
        }`,
        undo: () => void this.removeFromList(added),
      });
      await this.loadShopping();
    }
    return { added: added.length, failed };
  }

  private async add(row: StatusRow): Promise<boolean> {
    if (
      !this.connectivity.online() ||
      this.listAddState().get(row.productId)?.status === 'pending'
    ) {
      return false;
    }
    this.setListAdd(row.productId, { status: 'pending' });
    const result = await this.api.request(
      addProductToShoppingList(row.productId, row.missingAmount),
    );
    if (!result.ok) {
      this.setListAdd(row.productId, { status: 'failed', reason: errorReason(result.error) });
      return false;
    }
    this.setListAdd(row.productId, null);
    this.listedState.update((listed) => new Set([...listed, row.productId]));
    return true;
  }

  private async removeFromList(rows: readonly StatusRow[]): Promise<void> {
    for (const row of rows) {
      const result = await this.api.request(
        removeProductFromShoppingList(row.productId, row.missingAmount),
      );
      if (!result.ok) {
        this.notifier.show({ message: `Undo failed: ${errorReason(result.error)}` });
        break;
      }
    }
    await this.loadShopping();
  }

  private setListAdd(productId: number, state: ListAddState | null): void {
    this.listAddState.update((current) => {
      const next = new Map(current);
      if (state) {
        next.set(productId, state);
      } else {
        next.delete(productId);
      }
      return next;
    });
  }

  private async loadJournal(): Promise<void> {
    const result = await this.journalReader.read(JOURNAL_ROWS, this.stock.units(), this.now());
    if (result.ok) {
      this.journalState.set(result.value);
    }
  }

  async loadShopping(): Promise<void> {
    const [items, productList] = await Promise.all([
      this.api.request(shoppingListItems()),
      this.api.request(listObjects(products)),
    ]);
    if (productList.ok) {
      this.productsState.set(new Map(productList.value.map((product) => [product.id, product])));
    }
    if (!items.ok) {
      return;
    }
    const names = this.productsState();
    const pending = items.value.filter((item) => !item.done);
    this.listedState.set(
      new Set(pending.flatMap((item) => (item.productId === null ? [] : [item.productId]))),
    );
    this.shoppingState.set({
      pending: pending.length,
      done: items.value.length - pending.length,
      preview: pending
        .slice(0, PREVIEW_ITEMS)
        .map((item) =>
          item.productId === null ? (item.note ?? '') : (names.get(item.productId)?.name ?? ''),
        )
        .filter((name) => name !== ''),
    });
  }
}
