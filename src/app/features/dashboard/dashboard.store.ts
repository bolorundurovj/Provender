import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import * as v from 'valibot';
import { Api } from '../../api/core/api.service';
import { products } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import { CLOCK, localIsoDate } from '../../core/clock/clock';
import { NOTIFIER } from '../../core/notifications/notifier';
import { relativeDue } from '../../core/stock/format';
import { type JournalEntry, JournalReader } from '../../core/stock/journal';
import {
  type AttentionStatus,
  type StatusFilter,
  type StockRow,
} from '../../core/stock/stock-selectors';
import { StockStore } from '../../core/stock/stock.store';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';

export const DEFAULT_SHOPPING_LIST = 1;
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

const shoppingListSchema = v.array(
  v.object({
    id: v.number(),
    product_id: v.nullable(v.number()),
    note: v.nullable(v.string()),
    shopping_list_id: v.number(),
    done: v.picklist([0, 1]),
  }),
);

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

  readonly journal = this.journalState.asReadonly();
  readonly shopping = this.shoppingState.asReadonly();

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
      const reason = ('message' in result.error ? result.error.message : null) ?? result.error.kind;
      this.notifier.show({ message: `Undo failed: ${reason}` });
    }
  }

  private async loadJournal(): Promise<void> {
    const result = await this.journalReader.read(JOURNAL_ROWS, this.stock.units(), this.now());
    if (result.ok) {
      this.journalState.set(result.value);
    }
  }

  private async loadShopping(): Promise<void> {
    const [items, productList] = await Promise.all([
      this.api.request({
        service: 'grocy',
        method: 'GET',
        path: 'objects/shopping_list',
        query: { 'query[]': [`shopping_list_id=${String(DEFAULT_SHOPPING_LIST)}`] },
        schema: shoppingListSchema,
      }),
      this.api.request(listObjects(products)),
    ]);
    if (!items.ok) {
      return;
    }
    const names = new Map((productList.ok ? productList.value : []).map((p) => [p.id, p.name]));
    const pending = items.value.filter((item) => item.done === 0);
    this.shoppingState.set({
      pending: pending.length,
      done: items.value.length - pending.length,
      preview: pending
        .slice(0, PREVIEW_ITEMS)
        .map((item) =>
          item.product_id === null ? (item.note ?? '') : (names.get(item.product_id) ?? ''),
        )
        .filter((name) => name !== ''),
    });
  }
}
