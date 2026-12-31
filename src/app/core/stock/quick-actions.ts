import { Injectable, computed, inject } from '@angular/core';
import { type StockEntry, type StockItem } from '../../api/grocy/stock.models';
import { bookingCommand } from '../../api/grocy/bookings';
import { Connectivity } from '../connectivity/connectivity.service';
import { NOTIFIER } from '../notifications/notifier';
import { type BookingState, type TrackedBooking } from '../transactions/booking-coordinator';
import { BookingConflicts } from '../transactions/booking-conflicts';
import { TransactionCoordinator } from '../transactions/transaction-coordinator';
import { formatAmount } from './format';
import { StockStore } from './stock.store';

export type Availability =
  { readonly enabled: true } | { readonly enabled: false; readonly reason: string };

export const OFFLINE_REASON = 'Bookings are disabled until the connection returns.';
export const EMPTY_REASON = 'Not in stock';

export interface ConsumeOptions {
  readonly spoiled?: boolean;
  readonly stockEntryId?: string;
}

@Injectable({ providedIn: 'root' })
export class QuickActions {
  private readonly store = inject(StockStore);
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly connectivity = inject(Connectivity);
  private readonly notifier = inject(NOTIFIER);
  private readonly conflicts = inject(BookingConflicts);

  // Consume bookings Grocy refused, by product, shown as a failed row with Retry (States S3).
  readonly failed = computed(() => {
    const byProduct = new Map<number, TrackedBooking>();
    for (const booking of this.coordinator.bookings()) {
      const { state, request } = booking;
      if (
        request.command.action === 'consume' &&
        state.status === 'failed' &&
        state.error.kind !== 'InsufficientStock'
      ) {
        byProduct.set(request.command.productId, booking);
      }
    }
    return byProduct;
  });

  async retry(item: StockItem, booking: TrackedBooking): Promise<void> {
    const body = booking.request.command.request.body;
    const fields = body?.type === 'json' ? (body.value as Record<string, unknown>) : {};
    const amount = typeof fields['amount'] === 'number' ? fields['amount'] : 0;
    const outcome = await this.coordinator.retry(booking.id, item.amount);
    if (outcome && outcome.status !== 'duplicate') {
      this.report(
        item,
        outcome,
        { spoiled: fields['spoiled'] === true },
        booking.request.label,
        amount,
      );
    }
  }

  discard(booking: TrackedBooking): void {
    this.coordinator.dismiss(booking.id);
  }

  consumeAvailability(item: StockItem): Availability {
    if (!this.connectivity.online()) {
      return { enabled: false, reason: OFFLINE_REASON };
    }
    if (item.amount <= 0) {
      return { enabled: false, reason: EMPTY_REASON };
    }
    return { enabled: true };
  }

  consumeLabel(item: StockItem): string {
    return `Consume ${formatAmount(item.product.quickConsumeAmount, undefined)}`;
  }

  async consumeOne(item: StockItem, options: ConsumeOptions = {}): Promise<BookingState | null> {
    return this.consume(item, item.product.quickConsumeAmount, this.consumeLabel(item), options);
  }

  async consumeAll(item: StockItem, options: ConsumeOptions = {}): Promise<BookingState | null> {
    return this.consume(item, item.amount, 'Consume all', options);
  }

  async consumeEntry(item: StockItem, entry: StockEntry): Promise<BookingState | null> {
    return this.consume(item, entry.amount, 'Consume', { stockEntryId: entry.stockId });
  }

  private async consume(
    item: StockItem,
    amount: number,
    label: string,
    options: ConsumeOptions,
  ): Promise<BookingState | null> {
    if (!this.consumeAvailability(item).enabled) {
      return null;
    }
    const outcome = await this.coordinator.book({
      command: bookingCommand('consume', item.productId, {
        amount,
        spoiled: options.spoiled ?? false,
        ...(options.stockEntryId === undefined ? {} : { stockEntryId: options.stockEntryId }),
      }),
      label,
      expectedAmount: item.amount,
    });
    if (outcome.status === 'duplicate') {
      return null;
    }
    this.report(item, outcome, options, label, amount);
    return outcome;
  }

  openAvailability(item: StockItem): Availability {
    if (!this.connectivity.online()) {
      return { enabled: false, reason: OFFLINE_REASON };
    }
    if (item.amount - item.amountOpened < item.product.quickOpenAmount) {
      return { enabled: false, reason: `No unopened ${item.product.name} in stock` };
    }
    return { enabled: true };
  }

  async openOne(item: StockItem): Promise<BookingState | null> {
    if (!this.openAvailability(item).enabled) {
      return null;
    }
    const amount = item.product.quickOpenAmount;
    const outcome = await this.coordinator.book({
      command: bookingCommand('open', item.productId, { amount }),
      label: `Mark ${String(amount)} as opened`,
      expectedAmount: item.amount,
    });
    if (outcome.status === 'duplicate') {
      return null;
    }
    const unit = this.store.units().get(item.product.quantityUnitStockId);
    if (outcome.status === 'saved') {
      const transactionId = outcome.result.transactionId;
      const booking = this.coordinator
        .bookings()
        .find(
          (entry) =>
            entry.state.status === 'saved' && entry.state.result.transactionId === transactionId,
        );
      this.notifier.show({
        message: `Marked ${formatAmount(amount, unit)} of ${item.product.name} as opened`,
        undo: () => {
          if (booking) {
            void this.undo(booking.id);
          }
        },
      });
    } else if (outcome.status === 'failed' && outcome.error.kind === 'InsufficientStock') {
      void this.store.refreshProduct(item.productId);
      this.notifier.show({ message: `No unopened ${item.product.name} in stock` });
    } else {
      this.report(item, outcome, {}, `Mark ${String(amount)} as opened`, amount);
    }
    return outcome;
  }

  private report(
    item: StockItem,
    outcome: BookingState,
    options: ConsumeOptions,
    label: string,
    booked: number,
  ): void {
    const name = item.product.name;
    const unit = this.store.units().get(item.product.quantityUnitStockId);
    const amount = formatAmount(booked, unit);
    switch (outcome.status) {
      case 'saved': {
        const transactionId = outcome.result.transactionId;
        const booking = this.coordinator
          .bookings()
          .find(
            (entry) =>
              entry.state.status === 'saved' && entry.state.result.transactionId === transactionId,
          );
        this.notifier.show({
          message: `Removed ${amount} of ${name} from stock${options.spoiled ? ' (spoiled)' : ''}`,
          undo: () => {
            if (booking) {
              void this.undo(booking.id);
            }
          },
        });
        return;
      }
      case 'conflict':
        void this.store.refreshProduct(item.productId);
        if (this.conflicts.canAsk) {
          void this.resolveConflict(item, outcome, options, label, booked);
          return;
        }
        this.notifier.show({
          message: `${name} was changed on another device. Nothing was booked.`,
        });
        return;
      case 'failed':
        if (outcome.error.kind === 'InsufficientStock') {
          void this.store.refreshProduct(item.productId);
          this.notifier.show({
            message: `Only ${formatAmount(outcome.error.available, unit)} of ${name} in stock`,
          });
          return;
        }
        this.notifier.show({ message: `${name}: “${label}” was not saved` });
        return;
      case 'uncertain':
        this.notifier.show({
          message: `Grocy did not confirm “${label}” for ${name}. Check the stock journal before trying again.`,
        });
        return;
      case 'pending':
      case 'undone':
        return;
    }
  }

  private async resolveConflict(
    item: StockItem,
    outcome: BookingState & { status: 'conflict' },
    options: ConsumeOptions,
    label: string,
    booked: number,
  ): Promise<void> {
    const unit = this.store.units().get(item.product.quantityUnitStockId);
    const retried = await this.conflicts.resolve(outcome, {
      name: item.product.name,
      label,
      shown: formatAmount(outcome.expected, unit),
    });
    if (retried && retried.status !== 'duplicate') {
      this.report(item, retried, options, label, booked);
    }
  }

  private async undo(bookingId: number): Promise<void> {
    const result = await this.coordinator.undo(bookingId);
    if (!result.ok) {
      const reason = ('message' in result.error ? result.error.message : null) ?? result.error.kind;
      this.notifier.show({ message: `Undo failed: ${reason}` });
    }
  }
}
