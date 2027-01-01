import { ScanPreferences } from '../../platform/scanner/scan-preferences';
import { Router } from '@angular/router';
import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { bookingCommand } from '../../api/grocy/bookings';
import { getProductByBarcode, getProductDetails, getProductEntries } from '../../api/grocy/stock';
import { NEVER_DUE_DATE, type ProductDetails } from '../../api/grocy/stock.models';
import { addDays } from '../../api/grocy/stock-status';
import { CLOCK, localIsoDate } from '../../core/clock/clock';
import { NOTIFIER } from '../../core/notifications/notifier';
import { ShoppingListActions } from '../../core/shopping/shopping-list-actions';
import { formatAmount } from '../../core/stock/format';
import { BookingNotices } from '../../core/transactions/booking-notices';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';
import { type IconName } from '../../ui/icon/icons';

export const modes = [
  ['purchase', 'Purchase', 'Each scan opens a quick purchase with the product’s defaults.', 'plus'],
  ['consume', 'Consume', 'Each scan opens a quick consume.', 'consume'],
  [
    'spoiled',
    'Consume (spoiled)',
    'Scanned products are removed from stock and recorded as spoiled.',
    'warn',
  ],
  ['open', 'Mark as opened', 'Each scan marks one unit as opened.', 'open'],
  ['inventory', 'Inventory', 'Each scan asks for the actual stock amount.', 'inventory'],
  ['list', 'Add to shopping list', 'Scanned products are added to the shopping list.', 'cart'],
  ['info', 'Product information', 'Shows stock and due dates without booking anything.', 'info'],
] as const;
export type Mode = (typeof modes)[number][0];
export interface ScanResult {
  code: string;
  details: ProductDetails;
  amount: number;
  repeated: boolean;
  due: string;
  price: number | null;
  storeId: number | null;
  stockId?: string;
}
interface Entry {
  text: string;
  via: string;
  icon: IconName;
  undo: () => Promise<boolean>;
}

@Injectable()
export class ScanSession {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly tx = inject(TransactionCoordinator);
  private readonly notices = inject(BookingNotices);
  private readonly notify = inject(NOTIFIER);
  private readonly list = inject(ShoppingListActions);
  private readonly now = inject(CLOCK);
  readonly mode = signal<Mode>('purchase');
  readonly preferences = inject(ScanPreferences);
  readonly continuous = this.preferences.continuous;
  readonly pending = signal<ScanResult | null>(null);
  // A store picked during this session applies to the next purchases too: one trip, one store.
  private readonly tripStore = signal<number | null | undefined>(undefined);
  readonly unknown = signal('');
  readonly error = signal('');
  readonly history = signal<readonly Entry[]>([]);
  readonly saving = signal(false);
  readonly reading = signal(false);
  private last = { code: '', time: 0 };
  private epoch = 0;

  reset(mode = this.mode()): void {
    if (this.saving()) return;
    this.epoch++;
    if (mode !== this.mode()) this.last = { code: '', time: 0 };
    this.reading.set(false);
    this.pending.set(null);
    this.unknown.set('');
    this.error.set('');
    this.mode.set(mode);
  }
  async scan(raw: string): Promise<void> {
    const code = raw.trim();
    const now = this.now();
    if (
      !code ||
      this.saving() ||
      this.reading() ||
      (this.last.code === code && now.getTime() - this.last.time < 350)
    )
      return;
    this.last = { code, time: now.getTime() };
    const epoch = this.epoch;
    const previous = this.pending();
    this.error.set('');
    this.reading.set(true);
    try {
      const gc = /^grcy:([pbcr]):([1-9]\d*)(?::([a-zA-Z0-9_-]+))?$/.exec(code);
      const id = Number(gc?.[2]),
        stockId = gc?.[3];
      if (
        /^grcy:/i.test(code) &&
        (!gc || !Number.isSafeInteger(id) || (stockId && gc[1] !== 'p'))
      ) {
        this.reset();
        this.error.set('Invalid Grocycode');
        return;
      }
      if (gc && gc[1] !== 'p') {
        this.reset();
        if (gc[1] === 'r') await this.router.navigate(['/recipes', id]);
        else
          await this.router.navigate([gc[1] === 'c' ? '/chores' : '/batteries'], {
            queryParams: { scan: id },
          });
        return;
      }
      const result = await this.api.request(gc ? getProductDetails(id) : getProductByBarcode(code));
      if (epoch !== this.epoch) return;
      if (!result.ok) {
        this.pending.set(null);
        this.unknown.set('');
        if (!gc && result.error.kind === 'NotFound') {
          this.unknown.set(code);
        } else this.error.set('Could not look up the barcode. Try again.');
        return;
      }
      this.unknown.set('');
      const details = result.value;
      if (stockId) {
        const entries = await this.api.request(getProductEntries(id));
        if (epoch !== this.epoch) return;
        if (
          !entries.ok ||
          !entries.value.some((e) => e.productId === id && e.stockId === stockId)
        ) {
          this.pending.set(null);
          this.error.set('Stock entry not found.');
          return;
        }
      }
      const repeated =
        previous?.details.product.id === details.product.id && previous.stockId === stockId;
      this.pending.set({
        code,
        ...(stockId ? { stockId } : {}),
        details,
        repeated,
        amount: repeated ? previous.amount + 1 : 1,
        due: repeated ? previous.due : this.defaultDue(details, now),
        price: repeated ? previous.price : details.lastPrice,
        storeId: repeated ? previous.storeId : this.storeFor(details),
      });
    } finally {
      if (epoch === this.epoch) this.reading.set(false);
    }
  }
  setDue(date: string): void {
    this.pending.update((p) => (p ? { ...p, due: date || this.defaultDue(p.details) } : null));
  }
  private defaultDue(details: ProductDetails, now = this.now()): string {
    const days = details.product.defaultDueDays;
    return days < 0 ? NEVER_DUE_DATE : addDays(localIsoDate(now), days);
  }
  private storeFor(details: ProductDetails): number | null {
    const trip = this.tripStore();
    if (trip !== undefined) return trip;
    return details.product.shoppingLocationId ?? details.defaultShoppingLocationId;
  }
  setPrice(price: number | null): void {
    this.pending.update((p) => (p ? { ...p, price } : null));
  }
  setStore(storeId: number | null): void {
    this.tripStore.set(storeId);
    this.pending.update((p) => (p ? { ...p, storeId } : null));
  }
  adjust(step: number): void {
    this.pending.update((p) => (p ? { ...p, amount: Math.max(1, p.amount + step) } : null));
  }
  async confirm(): Promise<boolean> {
    const p = this.pending(),
      mode = this.mode();
    if (!p || this.saving() || this.reading() || mode === 'inventory' || mode === 'info')
      return false;
    this.saving.set(true);
    this.error.set('');
    try {
      const { details, amount } = p;
      const { product } = details;
      const id = product.id;
      const label = formatAmount(amount, details.quantityUnitStock) + ' of ' + product.name;
      let entry: Entry;
      if (mode === 'list') {
        const saved = await this.list.add(id, amount);
        if (!saved.ok) {
          this.error.set('Could not confirm the shopping list change.');
          return false;
        }
        entry = {
          text: 'Added ' + label + ' to the shopping list',
          ...this.source(mode),
          undo: () => this.list.remove([{ productId: id, amount, label }]),
        };
      } else {
        const command =
          mode === 'purchase'
            ? bookingCommand('purchase', id, {
                amount,
                locationId: product.locationId,
                dueDate: p.due,
                ...(p.price === null ? {} : { price: p.price }),
                ...(p.storeId === null ? {} : { shoppingLocationId: p.storeId }),
              })
            : mode === 'open'
              ? bookingCommand('open', id, {
                  amount,
                  ...(p.stockId ? { stockEntryId: p.stockId } : {}),
                })
              : bookingCommand('consume', id, {
                  amount,
                  ...(p.stockId ? { stockEntryId: p.stockId } : {}),
                  spoiled: mode === 'spoiled',
                });
        const outcome = await this.tx.book({ command, label, expectedAmount: details.stockAmount });
        if (outcome.status === 'duplicate') return false;
        if (outcome.status !== 'saved') {
          const message = this.notices.problem(outcome, product.name, label);
          if (outcome.status === 'uncertain' || outcome.status === 'conflict')
            this.pending.set(null);
          this.error.set(message ?? 'Booking failed.');
          return false;
        }
        const text =
          (mode === 'purchase' ? 'Purchased ' : mode === 'open' ? 'Opened ' : 'Consumed ') +
          label +
          (mode === 'spoiled' ? ' (spoiled)' : '');
        entry = {
          text,
          ...this.source(mode),
          undo: async () => (await this.tx.undoTransaction(outcome.result.transactionId, id)).ok,
        };
      }
      this.history.update((rows) => [entry, ...rows]);
      this.pending.set(null);
      this.notify.show({
        message: entry.text,
        undo: () => {
          void this.undo(entry);
        },
      });
      return true;
    } finally {
      this.saving.set(false);
    }
  }
  recordPurchase(productId: number, name: string, amount: string, transactionId: string): void {
    const entry: Entry = {
      text: 'New product · ' + name,
      via: 'Purchased ' + amount,
      icon: 'plus',
      undo: async () => (await this.tx.undoTransaction(transactionId, productId)).ok,
    };
    this.history.update((rows) => [entry, ...rows]);
  }
  private source(mode: Mode): Pick<Entry, 'via' | 'icon'> {
    const [, label, , icon] = modes.find(([key]) => key === mode) ?? modes[0];
    return { via: 'Grocy · ' + label, icon };
  }
  async undo(entry: Entry): Promise<void> {
    if (this.saving() || !this.history().includes(entry)) return;
    this.saving.set(true);
    try {
      if (await entry.undo()) {
        this.history.update((rows) => rows.filter((row) => row !== entry));
        this.notify.show({ message: 'Booking undone' });
      } else this.notify.show({ message: 'Could not undo booking.' });
    } finally {
      this.saving.set(false);
    }
  }
}
