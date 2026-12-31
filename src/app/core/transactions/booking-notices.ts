import { Injectable, inject } from '@angular/core';
import { NOTIFIER } from '../notifications/notifier';
import { type BookingState } from './booking-coordinator';
import { TransactionCoordinator } from './transaction-coordinator';

function reason(error: { kind: string; message?: string | null }): string {
  return error.message ?? error.kind;
}

// One wording for booking results wherever a booking starts: the toast with Undo after Grocy
// confirms, and the message shown when it did not.
@Injectable({ providedIn: 'root' })
export class BookingNotices {
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly notifier = inject(NOTIFIER);

  saved(message: string, outcome: BookingState & { status: 'saved' }): void {
    const transactionId = outcome.result.transactionId;
    const booking = this.coordinator
      .bookings()
      .find(
        (entry) =>
          entry.state.status === 'saved' && entry.state.result.transactionId === transactionId,
      );
    this.notifier.show({
      message,
      ...(booking
        ? {
            undo: () => {
              void this.undo(booking.id);
            },
          }
        : {}),
    });
  }

  // Text for an outcome that was not saved; null when there is nothing to say.
  problem(outcome: BookingState, name: string, label: string): string | null {
    switch (outcome.status) {
      case 'conflict':
        return `${name} was changed on another device. Nothing was booked.`;
      case 'failed':
        return `${name}: “${label}” was not saved. ${reason(outcome.error)}`;
      case 'uncertain':
        return `Grocy did not confirm “${label}” for ${name}. Check the stock journal before trying again.`;
      case 'saved':
      case 'pending':
      case 'undone':
        return null;
    }
  }

  private async undo(bookingId: number): Promise<void> {
    const result = await this.coordinator.undo(bookingId);
    if (!result.ok) {
      this.notifier.show({ message: `Undo failed: ${reason(result.error)}` });
    }
  }
}
