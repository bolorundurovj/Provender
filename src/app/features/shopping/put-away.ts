import { Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { bookingCommand } from '../../api/grocy/bookings';
import { stores } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import { getProductDetails } from '../../api/grocy/stock';
import { NEVER_DUE_DATE, type ProductDetails } from '../../api/grocy/stock.models';
import { addDays } from '../../api/grocy/stock-status';
import { CLOCK, localIsoDate } from '../../core/clock/clock';
import { NOTIFIER } from '../../core/notifications/notifier';
import { formatAmount, formatMoney } from '../../core/stock/format';
import { StockStore } from '../../core/stock/stock.store';
import { BookingNotices } from '../../core/transactions/booking-notices';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';
import { type ShoppingListRow, ShoppingListStore } from './shopping-list.store';

export interface PutAwayRow {
  readonly item: ShoppingListRow;
  readonly name: string;
  readonly detail: string;
  readonly amount: string;
}

interface Booked {
  readonly item: ShoppingListRow;
  readonly productId: number;
  readonly transactionId: string;
}

// Books the done items of a shopping list one by one. Each row leaves the list only after Grocy
// confirmed its purchase, so a retry continues with the first row that was not booked.
@Injectable()
export class PutAway {
  private readonly api = inject(Api);
  private readonly list = inject(ShoppingListStore);
  private readonly stock = inject(StockStore);
  private readonly tx = inject(TransactionCoordinator);
  private readonly notices = inject(BookingNotices);
  private readonly notify = inject(NOTIFIER);
  private readonly now = inject(CLOCK);
  private readonly details = new Map<number, ProductDetails>();
  private storeNames = new Map<number, string>();
  private booked: Booked[] = [];
  private readonly removed = new Set<number>();
  private items: readonly ShoppingListRow[] = [];

  readonly rows = signal<readonly PutAwayRow[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly products = computed(() => this.rows().filter((row) => row.item.productId !== null));
  readonly cta = computed(() => {
    const count = this.products().length;
    return count === 0 ? 'Remove from the list' : `Purchase ${String(count)} ${products(count)}`;
  });

  async load(items: readonly ShoppingListRow[]): Promise<boolean> {
    this.items = items;
    this.booked = [];
    this.removed.clear();
    this.error.set('');
    this.loading.set(true);
    try {
      const ids = [...new Set(items.flatMap((item) => item.productId ?? []))];
      const [storeList, ...details] = await Promise.all([
        this.api.request(listObjects(stores)),
        ...ids.map((id) => this.api.request(getProductDetails(id))),
      ]);
      if (storeList.ok) this.storeNames = new Map(storeList.value.map((s) => [s.id, s.name]));
      for (const result of details) {
        if (!result.ok) {
          this.error.set('Could not load the products from Grocy. Try again.');
          return false;
        }
        this.details.set(result.value.product.id, result.value);
      }
      this.rows.set(items.map((item) => this.row(item)));
      return true;
    } finally {
      this.loading.set(false);
    }
  }

  async confirm(): Promise<boolean> {
    if (this.saving()) return false;
    this.saving.set(true);
    this.error.set('');
    try {
      for (const item of this.items) {
        if (this.isDone(item)) continue;
        if (item.productId !== null && !this.booked.some((b) => b.item.id === item.id)) {
          const booked = await this.purchase(item, item.productId);
          if (!booked) return false;
          this.booked.push(booked);
        }
        if (!(await this.list.removeItem(item.id))) {
          this.error.set(`${this.name(item)} was booked but is still on the list. Try again.`);
          return false;
        }
        this.removed.add(item.id);
      }
      this.announce();
      return true;
    } finally {
      this.saving.set(false);
    }
  }

  async removeOnly(): Promise<boolean> {
    if (this.saving()) return false;
    this.saving.set(true);
    this.error.set('');
    try {
      const cleared = await this.list.clearDone();
      if (!cleared) this.error.set('Could not remove the done items from the list.');
      return cleared;
    } finally {
      this.saving.set(false);
    }
  }

  private isDone(item: ShoppingListRow): boolean {
    return this.removed.has(item.id);
  }

  private async purchase(item: ShoppingListRow, productId: number): Promise<Booked | null> {
    const details = this.details.get(productId);
    if (!details) {
      this.error.set(`Could not load ${this.name(item)} from Grocy.`);
      return null;
    }
    const { product, lastPrice } = details;
    const shop = product.shoppingLocationId ?? details.defaultShoppingLocationId;
    const days = product.defaultDueDays;
    const label = formatAmount(item.amount, details.quantityUnitStock) + ' of ' + product.name;
    const outcome = await this.tx.book({
      command: bookingCommand('purchase', productId, {
        amount: item.amount,
        locationId: product.locationId,
        dueDate: days < 0 ? NEVER_DUE_DATE : addDays(localIsoDate(this.now()), days),
        ...(lastPrice === null ? {} : { price: lastPrice }),
        ...(shop === null ? {} : { shoppingLocationId: shop }),
      }),
      label,
      expectedAmount: details.stockAmount,
    });
    if (outcome.status === 'duplicate') return null;
    if (outcome.status !== 'saved') {
      this.error.set(
        this.notices.problem(outcome, product.name, label) ?? `${product.name} was not purchased.`,
      );
      return null;
    }
    return { item, productId, transactionId: outcome.result.transactionId };
  }

  private announce(): void {
    const booked = [...this.booked];
    const notes = this.items.filter((item) => item.productId === null);
    if (booked.length === 0) {
      this.notify.show({ message: 'Removed the done items from the list' });
      return;
    }
    const listName = this.list.lists().find((l) => l.id === this.items[0]?.listId)?.name;
    this.notify.show({
      message: `Purchased ${String(booked.length)} ${products(booked.length)}${
        listName ? ` from ${listName}` : ''
      }`,
      undo: () => {
        void this.undo(booked, notes);
      },
    });
  }

  private async undo(booked: readonly Booked[], notes: readonly ShoppingListRow[]): Promise<void> {
    let undone = true;
    for (const entry of [...booked].reverse()) {
      const result = await this.tx.undoTransaction(entry.transactionId, entry.productId);
      if (!result.ok) {
        undone = false;
        continue;
      }
      await this.list.addProduct(entry.productId, entry.item.amount);
    }
    for (const note of notes) if (note.note) await this.list.addNote(note.note);
    this.notify.show({
      message: undone
        ? 'Purchases undone'
        : 'Could not undo every purchase. Check the stock journal.',
    });
  }

  private row(item: ShoppingListRow): PutAwayRow {
    const details = item.productId === null ? undefined : this.details.get(item.productId);
    if (!details) {
      return {
        item,
        name: this.name(item),
        detail: 'Note only, removed from the list',
        amount: `×${String(item.amount)}`,
      };
    }
    const { product, lastPrice, quantityUnitStock } = details;
    const location = this.stock.locations().get(product.locationId) ?? details.locationName;
    const shop = product.shoppingLocationId ?? details.defaultShoppingLocationId;
    const parts = [
      location ? `To ${location}` : null,
      lastPrice === null
        ? null
        : `${formatMoney(lastPrice, this.stock.currency())} per ${quantityUnitStock.name}`,
      shop === null ? null : (this.storeNames.get(shop) ?? null),
    ];
    return {
      item,
      name: product.name,
      detail: parts.filter((part) => part !== null).join(' · '),
      amount: formatAmount(item.amount, quantityUnitStock),
    };
  }

  private name(item: ShoppingListRow): string {
    return item.productName ?? item.note ?? 'Item';
  }
}

function products(count: number): string {
  return count === 1 ? 'product' : 'products';
}
