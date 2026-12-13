import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { type ApiError } from '../../api/core/api-error';
import { type StockLogEntry } from '../../api/grocy/stock.models';
import { CLOCK } from '../../core/clock/clock';
import { NOTIFIER } from '../../core/notifications/notifier';
import { errorReason } from '../../core/shopping/shopping-list-actions';
import {
  type JournalEntry,
  type JournalKind,
  type JournalNames,
  JournalReader,
  journalEntries,
} from '../../core/stock/journal';
import { StockStore } from '../../core/stock/stock.store';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';

export type JournalFilter = 'all' | 'purchase' | 'consume' | 'transfer' | 'inventory' | 'opened';

export const JOURNAL_FILTERS: readonly {
  readonly filter: JournalFilter;
  readonly label: string;
}[] = [
  { filter: 'all', label: 'All' },
  { filter: 'purchase', label: 'Purchase' },
  { filter: 'consume', label: 'Consume' },
  { filter: 'transfer', label: 'Transfer' },
  { filter: 'inventory', label: 'Inventory correction' },
  { filter: 'opened', label: 'Product opened' },
];

export const PAGE_ROWS = 50;

function matches(kind: JournalKind, filter: JournalFilter): boolean {
  return filter === 'all' || kind === filter || (filter === 'consume' && kind === 'spoiled');
}

@Injectable()
export class JournalStore {
  private readonly reader = inject(JournalReader);
  private readonly stock = inject(StockStore);
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly notifier = inject(NOTIFIER);
  private readonly now = inject(CLOCK);
  private readonly rowsState = signal<readonly StockLogEntry[]>([]);
  private readonly namesState = signal<JournalNames | null>(null);
  private readonly moreState = signal(false);
  private readonly loadingState = signal(false);
  private readonly errorState = signal<ApiError | null>(null);
  private readonly undoingState = signal<string | null>(null);

  readonly filter = signal<JournalFilter>('all');
  readonly hasMore = this.moreState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly undoing = this.undoingState.asReadonly();

  // Undo stays on the newest booking overall, whichever filter is shown (R-TX-3).
  readonly entries = computed<readonly JournalEntry[]>(() => {
    const names = this.namesState();
    if (!names) {
      return [];
    }
    const filter = this.filter();
    return journalEntries(this.rowsState(), names, this.now()).filter((entry) =>
      matches(entry.kind, filter),
    );
  });

  constructor() {
    const stop = this.coordinator.onChange(() => {
      void this.reload();
    });
    inject(DestroyRef).onDestroy(stop);
  }

  async load(): Promise<void> {
    if (this.stock.lastUpdated() === null) {
      await this.stock.refresh();
    }
    await this.fetch(PAGE_ROWS, 0, false);
  }

  async loadMore(): Promise<void> {
    await this.fetch(PAGE_ROWS, this.rowsState().length, true);
  }

  async undo(entry: JournalEntry): Promise<void> {
    if (this.undoingState() !== null) {
      return;
    }
    this.undoingState.set(entry.transactionId);
    const result = await this.coordinator.undoTransaction(entry.transactionId, entry.productId);
    this.undoingState.set(null);
    if (!result.ok) {
      this.notifier.show({ message: `Undo failed: ${errorReason(result.error)}` });
      return;
    }
    await this.reload();
  }

  private async reload(): Promise<void> {
    await this.fetch(Math.max(PAGE_ROWS, this.rowsState().length), 0, false);
  }

  private async fetch(limit: number, offset: number, append: boolean): Promise<void> {
    this.loadingState.set(true);
    const page = await this.reader.load({ limit, offset }, this.stock.units());
    this.loadingState.set(false);
    if (!page.ok) {
      this.errorState.set(page.error);
      return;
    }
    this.errorState.set(null);
    this.namesState.set(page.value.names);
    this.rowsState.update((rows) => (append ? [...rows, ...page.value.rows] : page.value.rows));
    this.moreState.set(page.value.rows.length === limit);
  }
}
