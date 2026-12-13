import { computed, signal } from '@angular/core';
import { type ApiRequester, SLOW_REQUEST_MS } from '../../api/core/api-client';
import { type ApiError, type ApiErrorKind } from '../../api/core/api-error';
import {
  type BookingAction,
  type BookingCommand,
  type BookingError,
  type BookingResult,
  sendBooking,
  undoTransaction,
} from '../../api/grocy/bookings';
import { getProductDetails, getStockLog } from '../../api/grocy/stock';
import { type StockLogEntry, type StockTransactionType } from '../../api/grocy/stock.models';

export interface BookingRequest {
  readonly command: BookingCommand;
  readonly label: string;
  readonly expectedAmount?: number;
}

export type BookingState =
  | { readonly status: 'pending' }
  | { readonly status: 'saved'; readonly result: BookingResult }
  | { readonly status: 'failed'; readonly error: BookingError; readonly retryable: boolean }
  | { readonly status: 'conflict'; readonly expected: number; readonly actual: number }
  | { readonly status: 'uncertain'; readonly error: ApiError }
  | { readonly status: 'undone'; readonly result: BookingResult };

export interface TrackedBooking {
  readonly id: number;
  readonly request: BookingRequest;
  readonly state: BookingState;
}

export type BookingOutcome = BookingState | { readonly status: 'duplicate' };

export interface BookingChange {
  readonly productId: number;
  readonly action: BookingAction | 'undo';
}

export type UndoOutcome = { readonly ok: true } | { readonly ok: false; readonly error: ApiError };

const AMBIGUOUS: ReadonlySet<ApiErrorKind> = new Set(['Network', 'Timeout', 'Cancelled']);

const LOG_TYPES: Readonly<Record<BookingAction, StockTransactionType>> = {
  purchase: 'purchase',
  consume: 'consume',
  open: 'product-opened',
  transfer: 'transfer_from',
  inventory: 'inventory-correction',
};

const RECONCILE_WINDOW = 20;

function keyOf(command: BookingCommand): string {
  return `${String(command.productId)}:${command.action}`;
}

export class BookingCoordinator {
  private readonly trackedState = signal<readonly TrackedBooking[]>([]);
  private readonly inFlight = new Set<string>();
  private readonly slowState = signal<ReadonlySet<number>>(new Set());
  private readonly controllers = new Map<number, AbortController>();
  private readonly listeners = new Set<(change: BookingChange) => void>();
  private nextId = 0;

  readonly bookings = this.trackedState.asReadonly();
  readonly pending = computed(() =>
    this.trackedState().filter((booking) => booking.state.status === 'pending'),
  );
  // Bookings Grocy has not answered for 8 seconds; they can still be cancelled (States S2).
  readonly slow = computed(() =>
    this.trackedState().filter(
      (booking) => booking.state.status === 'pending' && this.slowState().has(booking.id),
    ),
  );
  readonly needsAttention = computed(() =>
    this.trackedState().filter((booking) =>
      ['failed', 'conflict', 'uncertain'].includes(booking.state.status),
    ),
  );

  constructor(private readonly api: ApiRequester) {}

  onChange(listener: (change: BookingChange) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  isInFlight(command: BookingCommand): boolean {
    return this.inFlight.has(keyOf(command));
  }

  async book(request: BookingRequest): Promise<BookingOutcome> {
    const key = keyOf(request.command);
    if (this.inFlight.has(key)) {
      return { status: 'duplicate' };
    }
    this.inFlight.add(key);
    this.nextId += 1;
    const id = this.nextId;
    this.trackedState.update((list) => [...list, { id, request, state: { status: 'pending' } }]);
    const controller = new AbortController();
    this.controllers.set(id, controller);
    const slowTimer = setTimeout(() => {
      this.slowState.update((ids) => new Set(ids).add(id));
    }, SLOW_REQUEST_MS);
    try {
      const state = await this.execute(request, controller.signal);
      this.setState(id, state);
      if (state.status === 'saved') {
        this.emit({ productId: request.command.productId, action: request.command.action });
      }
      return state;
    } finally {
      clearTimeout(slowTimer);
      this.inFlight.delete(key);
      this.controllers.delete(id);
      this.slowState.update((ids) => {
        const next = new Set(ids);
        next.delete(id);
        return next;
      });
    }
  }

  // Stops waiting for a booking; whether Grocy recorded it is then checked in the stock log.
  cancel(bookingId: number): void {
    this.controllers.get(bookingId)?.abort();
  }

  async undo(bookingId: number): Promise<UndoOutcome> {
    const booking = this.trackedState().find((entry) => entry.id === bookingId);
    if (booking?.state.status !== 'saved') {
      return {
        ok: false,
        error: {
          kind: 'Validation',
          message: 'Only a saved booking can be undone',
          service: 'grocy',
          method: 'POST',
          path: 'stock/transactions/undo',
        },
      };
    }
    const result = booking.state.result;
    const response = await this.api.request(undoTransaction(result.transactionId));
    if (!response.ok) {
      return response;
    }
    this.setState(bookingId, { status: 'undone', result });
    this.emit({ productId: booking.request.command.productId, action: 'undo' });
    return { ok: true };
  }

  async undoTransaction(transactionId: string, productId: number): Promise<UndoOutcome> {
    const response = await this.api.request(undoTransaction(transactionId));
    if (!response.ok) {
      return response;
    }
    this.trackedState.update((list) =>
      list.map((entry) =>
        entry.state.status === 'saved' && entry.state.result.transactionId === transactionId
          ? { ...entry, state: { status: 'undone', result: entry.state.result } }
          : entry,
      ),
    );
    this.emit({ productId, action: 'undo' });
    return { ok: true };
  }

  dismiss(bookingId: number): void {
    this.trackedState.update((list) => list.filter((entry) => entry.id !== bookingId));
  }

  // Sends a booking that was not saved again; the old entry is replaced by the new attempt.
  async retry(bookingId: number, expectedAmount?: number): Promise<BookingOutcome | null> {
    const booking = this.trackedState().find((entry) => entry.id === bookingId);
    if (!booking || booking.state.status === 'saved' || booking.state.status === 'pending') {
      return null;
    }
    this.dismiss(bookingId);
    return this.book(
      expectedAmount === undefined ? booking.request : { ...booking.request, expectedAmount },
    );
  }

  private async execute(request: BookingRequest, abort: AbortSignal): Promise<BookingState> {
    const command = {
      ...request.command,
      request: { ...request.command.request, signal: abort },
    };
    const [details, baseline] = await Promise.all([
      this.api.request({ ...getProductDetails(command.productId), signal: abort }),
      this.api.request({
        ...getStockLog({ productId: command.productId, limit: 1 }),
        signal: abort,
      }),
    ]);
    if (!details.ok) {
      return {
        status: 'failed',
        error: details.error,
        retryable: AMBIGUOUS.has(details.error.kind),
      };
    }
    if (
      request.expectedAmount !== undefined &&
      details.value.stockAmount !== request.expectedAmount
    ) {
      return {
        status: 'conflict',
        expected: request.expectedAmount,
        actual: details.value.stockAmount,
      };
    }
    const lastLogId = baseline.ok ? (baseline.value[0]?.id ?? 0) : null;
    const outcome = await sendBooking(this.api, command);
    if (outcome.ok) {
      return { status: 'saved', result: outcome.value };
    }
    const error = outcome.error;
    if (error.kind === 'InsufficientStock' || !AMBIGUOUS.has(error.kind)) {
      return { status: 'failed', error, retryable: false };
    }
    return this.reconcile(command, lastLogId, error);
  }

  private async reconcile(
    command: BookingCommand,
    lastLogId: number | null,
    error: ApiError,
  ): Promise<BookingState> {
    if (lastLogId === null) {
      return { status: 'uncertain', error };
    }
    const log = await this.api.request(
      getStockLog({ productId: command.productId, limit: RECONCILE_WINDOW }),
    );
    if (!log.ok) {
      return { status: 'uncertain', error };
    }
    const type = LOG_TYPES[command.action];
    const booked = log.value.filter(
      (row: StockLogEntry) => row.id > lastLogId && row.type === type && !row.undone,
    );
    const first = booked.at(-1);
    if (!first) {
      return { status: 'failed', error, retryable: true };
    }
    const entries = log.value.filter((row) => row.transactionId === first.transactionId);
    return { status: 'saved', result: { transactionId: first.transactionId, entries } };
  }

  private setState(id: number, state: BookingState): void {
    this.trackedState.update((list) =>
      list.map((entry) => (entry.id === id ? { ...entry, state } : entry)),
    );
  }

  private emit(change: BookingChange): void {
    for (const listener of this.listeners) {
      listener(change);
    }
  }
}
