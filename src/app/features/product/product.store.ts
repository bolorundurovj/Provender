import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type ApiError } from '../../api/core/api-error';
import { type ProductBarcode, productBarcodes, stores } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import { getProductEntries } from '../../api/grocy/stock';
import { type StockEntry } from '../../api/grocy/stock.models';
import { CLOCK } from '../../core/clock/clock';
import { NOTIFIER } from '../../core/notifications/notifier';
import { errorReason } from '../../core/shopping/shopping-list-actions';
import { type JournalEntry, JournalReader } from '../../core/stock/journal';
import { StockStore } from '../../core/stock/stock.store';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';

const JOURNAL_ROWS = 4;

@Injectable()
export class ProductStore {
  readonly stock = inject(StockStore);
  private readonly api = inject(Api);
  private readonly journalReader = inject(JournalReader);
  private readonly now = inject(CLOCK);
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly notifier = inject(NOTIFIER);
  private readonly productIdState = signal<number | null>(null);
  private readonly entriesState = signal<readonly StockEntry[]>([]);
  private readonly barcodesState = signal<readonly ProductBarcode[]>([]);
  private readonly storesState = signal<ReadonlyMap<number, string>>(new Map());
  private readonly journalState = signal<readonly JournalEntry[]>([]);
  private readonly errorState = signal<ApiError | null>(null);

  readonly productId = this.productIdState.asReadonly();
  readonly entries = this.entriesState.asReadonly();
  readonly barcodes = this.barcodesState.asReadonly();
  readonly stores = this.storesState.asReadonly();
  readonly journal = this.journalState.asReadonly();
  readonly error = this.errorState.asReadonly();

  readonly details = computed(() => {
    const id = this.productIdState();
    return id === null ? null : (this.stock.details().get(id) ?? null);
  });

  readonly row = computed(() => {
    const id = this.productIdState();
    return this.stock.rows().find((row) => row.item.productId === id) ?? null;
  });

  constructor() {
    const stop = this.coordinator.onChange((change) => {
      if (change.productId === this.productIdState()) {
        void Promise.all([this.loadEntries(change.productId), this.loadJournal(change.productId)]);
      }
    });
    inject(DestroyRef).onDestroy(stop);
  }

  async load(productId: number): Promise<void> {
    this.productIdState.set(productId);
    this.errorState.set(null);
    if (this.stock.lastUpdated() === null) {
      await this.stock.refresh();
    }
    const loaded = this.stock.details().get(productId) ?? (await this.stock.loadProduct(productId));
    if (!loaded) {
      this.errorState.set(this.stock.error());
      return;
    }
    await Promise.all([
      this.loadEntries(productId),
      this.loadBarcodes(productId),
      this.loadStores(),
      this.loadJournal(productId),
    ]);
  }

  // Older bookings are undone from here: the newest one of this product (design note, R-TX-3).
  async undo(entry: JournalEntry): Promise<void> {
    const result = await this.coordinator.undoTransaction(entry.transactionId, entry.productId);
    if (!result.ok) {
      this.notifier.show({ message: `Undo failed: ${errorReason(result.error)}` });
    }
  }

  private async loadEntries(productId: number): Promise<void> {
    const result = await this.api.request(getProductEntries(productId));
    if (result.ok) {
      this.entriesState.set(
        [...result.value].sort((a, b) =>
          (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31'),
        ),
      );
    }
  }

  private async loadBarcodes(productId: number): Promise<void> {
    const result = await this.api.request(
      listObjects(productBarcodes, { where: { product_id: productId } }),
    );
    if (result.ok) {
      this.barcodesState.set(result.value.filter((barcode) => barcode.productId === productId));
    }
  }

  private async loadStores(): Promise<void> {
    const result = await this.api.request(listObjects(stores));
    if (result.ok) {
      this.storesState.set(new Map(result.value.map((store) => [store.id, store.name])));
    }
  }

  private async loadJournal(productId: number): Promise<void> {
    const result = await this.journalReader.read(
      JOURNAL_ROWS,
      this.stock.units(),
      this.now(),
      productId,
    );
    if (result.ok) {
      this.journalState.set(result.value.filter((entry) => entry.productId === productId));
    }
  }
}
