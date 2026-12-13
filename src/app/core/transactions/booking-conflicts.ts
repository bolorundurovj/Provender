import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { getStockLog } from '../../api/grocy/stock';
import { type StockTransactionType } from '../../api/grocy/stock.models';
import { CONFIRMER } from '../notifications/confirmer';
import { formatAmount } from '../stock/format';
import { type BookingOutcome, type BookingState } from './booking-coordinator';
import { TransactionCoordinator } from './transaction-coordinator';

const CAUSES: Readonly<Record<StockTransactionType, string>> = {
  purchase: 'a purchase',
  consume: 'a consume',
  'inventory-correction': 'an inventory correction',
  'product-opened': 'marking it as opened',
  transfer_from: 'a transfer',
  transfer_to: 'a transfer',
  'stock-edit-old': 'a stock edit',
  'stock-edit-new': 'a stock edit',
  'self-production': 'a production',
};

export interface ConflictContext {
  readonly name: string;
  readonly label: string;
  // The amount this screen showed, with its unit.
  readonly shown: string;
}

// States S3: a booking was not sent because Grocy's stock differs from what the screen showed.
// The user can book again against the amount Grocy has now, or cancel.
@Injectable({ providedIn: 'root' })
export class BookingConflicts {
  private readonly api = inject(Api);
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly confirmer = inject(CONFIRMER, { optional: true });

  get canAsk(): boolean {
    return this.confirmer !== null;
  }

  // The outcome of the second attempt, or null when the user cancelled.
  async resolve(
    outcome: BookingState & { status: 'conflict' },
    context: ConflictContext,
  ): Promise<BookingOutcome | null> {
    const booking = this.coordinator.bookings().find((entry) => entry.state === outcome);
    if (!booking || !this.confirmer) return null;
    const productId = booking.request.command.productId;
    const log = await this.api.request(getStockLog({ productId, limit: 1 }));
    const type = log.ok ? log.value[0]?.type : undefined;
    const cause = type ? CAUSES[type] : 'a change';
    const now = formatAmount(outcome.actual, undefined);
    const confirmed = await this.confirmer.confirm({
      title: `${context.name} was changed on another device`,
      body: `This screen showed ${context.shown}; Grocy now has ${now} after ${cause} on another device. Your ${context.label} was not sent.`,
      confirmLabel: `${context.label} of ${now}`,
      destructive: false,
    });
    if (!confirmed) {
      this.coordinator.dismiss(booking.id);
      return null;
    }
    return this.coordinator.retry(booking.id, outcome.actual);
  }
}
