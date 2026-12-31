import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { type ApiError } from '../../api/core/api-error';
import { bookingResultSchema, type BookingResult } from '../../api/grocy/bookings';
import { NOTIFIER, type Notification } from '../notifications/notifier';
import { type BookingState, type TrackedBooking } from './booking-coordinator';
import { TransactionCoordinator } from './transaction-coordinator';
import { BookingNotices } from './booking-notices';

const context = {
  service: 'grocy',
  method: 'POST',
  path: 'stock/products/1/add',
} as const;

const networkError: ApiError = { kind: 'Network', ...context };
const timeoutError: ApiError = { kind: 'Timeout', ...context };
const serverError: ApiError = {
  kind: 'ServerError',
  status: 500,
  message: 'Nope',
  ...context,
};

const result: BookingResult = { transactionId: 'tx-1', entries: [] };
const saved: BookingState = { status: 'saved', result };

function booking(id: number, state: BookingState): TrackedBooking {
  return {
    id,
    request: {
      label: 'Purchase',
      command: {
        action: 'purchase',
        productId: 1,
        request: {
          service: 'grocy',
          method: 'POST',
          path: 'stock/products/1/add',
          schema: bookingResultSchema,
        },
      },
    },
    state,
  };
}

type UndoOutcome = { ok: true } | { ok: false; error: ApiError };

function setup(tracked: TrackedBooking[] = [], undoOutcome: UndoOutcome = { ok: true }) {
  const notifications: Notification[] = [];
  const undo = vi.fn().mockResolvedValue(undoOutcome);
  TestBed.configureTestingModule({
    providers: [
      BookingNotices,
      { provide: NOTIFIER, useValue: { show: (n: Notification) => notifications.push(n) } },
      { provide: TransactionCoordinator, useValue: { bookings: () => tracked, undo } },
    ],
  });
  return { notices: TestBed.inject(BookingNotices), notifications, undo };
}

describe('BookingNotices', () => {
  it('offers Undo only when the booking is still tracked', () => {
    const { notices, notifications } = setup([booking(7, saved)]);
    notices.saved('Added 1 Pot of Yoghurt to stock', saved);
    expect(notifications[0]?.message).toBe('Added 1 Pot of Yoghurt to stock');
    expect(notifications[0]?.undo).toBeTypeOf('function');
  });

  it('shows no Undo action when the booking cannot be found', () => {
    const { notices, notifications } = setup([]);
    notices.saved('Added 1 Pot of Yoghurt to stock', saved);
    expect(notifications[0]?.undo).toBeUndefined();
  });

  it('reports an undo that Grocy refuses', async () => {
    const { notices, notifications, undo } = setup([booking(7, saved)], {
      ok: false,
      error: networkError,
    });
    notices.saved('Added 1 Pot of Yoghurt to stock', saved);
    notifications[0]?.undo?.();
    await vi.waitFor(() => {
      expect(notifications.at(-1)?.message).toBe('Undo failed: Network');
    });
    expect(undo).toHaveBeenCalledWith(7);
  });

  it('falls back to the error kind when there is no message', async () => {
    const { notices, notifications } = setup([booking(7, saved)], {
      ok: false,
      error: timeoutError,
    });
    notices.saved('Added 1 Pot of Yoghurt to stock', saved);
    notifications[0]?.undo?.();
    await vi.waitFor(() => {
      expect(notifications.at(-1)?.message).toBe('Undo failed: Timeout');
    });
  });

  it('explains a conflict', () => {
    const { notices } = setup();
    const outcome: BookingState = { status: 'conflict', expected: 1, actual: 2 };
    expect(notices.problem(outcome, 'Milk', 'Purchase')).toBe(
      'Milk was changed on another device. Nothing was booked.',
    );
  });

  it('explains a failure with its message', () => {
    const { notices } = setup();
    const outcome: BookingState = {
      status: 'failed',
      error: serverError,
      retryable: true,
    };
    expect(notices.problem(outcome, 'Milk', 'Purchase')).toBe(
      'Milk: “Purchase” was not saved. Nope',
    );
  });

  it('explains a failure without a message', () => {
    const { notices } = setup();
    const outcome: BookingState = {
      status: 'failed',
      error: networkError,
      retryable: true,
    };
    expect(notices.problem(outcome, 'Milk', 'Purchase')).toBe(
      'Milk: “Purchase” was not saved. Network',
    );
  });

  it('explains an unconfirmed booking', () => {
    const { notices } = setup();
    const outcome: BookingState = { status: 'uncertain', error: timeoutError };
    expect(notices.problem(outcome, 'Milk', 'Purchase')).toBe(
      'Grocy did not confirm “Purchase” for Milk. Check the stock journal before trying again.',
    );
  });

  it('says nothing once the booking is saved, pending or undone', () => {
    const { notices } = setup();
    const pending: BookingState = { status: 'pending' };
    const undone: BookingState = { status: 'undone', result };
    expect(notices.problem(saved, 'Milk', 'Purchase')).toBeNull();
    expect(notices.problem(pending, 'Milk', 'Purchase')).toBeNull();
    expect(notices.problem(undone, 'Milk', 'Purchase')).toBeNull();
  });
});
