import * as v from 'valibot';
import { type ApiRequest, type ApiRequester } from '../core/api-client';
import { type ApiError, type ApiErrorContext } from '../core/api-error';
import { getProductDetails, getProductLocations } from './stock';
import { type StockLogEntry } from './stock.models';
import { stockLogEntrySchema } from './stock.schemas';

export interface BookingResult {
  readonly transactionId: string;
  readonly entries: readonly StockLogEntry[];
}

export const bookingResultSchema = v.pipe(
  v.array(stockLogEntrySchema),
  v.minLength(1),
  v.check(
    (rows) => rows.every((row) => row.transactionId === rows[0]?.transactionId),
    'All booking rows must belong to one transaction',
  ),
  v.transform((rows): BookingResult => ({
    transactionId: rows[0]?.transactionId ?? '',
    entries: rows,
  })),
);

export interface PurchaseInput {
  readonly amount: number;
  readonly dueDate?: string;
  readonly price?: number;
  readonly locationId?: number;
  readonly shoppingLocationId?: number;
  readonly note?: string;
}

export interface ConsumeInput {
  readonly amount: number;
  readonly spoiled?: boolean;
  readonly locationId?: number;
  readonly stockEntryId?: string;
}

export interface OpenInput {
  readonly amount: number;
  readonly stockEntryId?: string;
}

export interface TransferInput {
  readonly amount: number;
  readonly fromLocationId: number;
  readonly toLocationId: number;
  readonly stockEntryId?: string;
}

export interface InventoryInput {
  readonly newAmount: number;
  readonly dueDate?: string;
  readonly locationId?: number;
  readonly price?: number;
}

export type BookingAction = 'purchase' | 'consume' | 'open' | 'transfer' | 'inventory';

const ACTION_PATHS: Readonly<Record<BookingAction, string>> = {
  purchase: 'add',
  consume: 'consume',
  open: 'open',
  transfer: 'transfer',
  inventory: 'inventory',
};

function defined(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

function booking(
  action: BookingAction,
  productId: number,
  body: Record<string, unknown>,
): ApiRequest<BookingResult> {
  return {
    service: 'grocy',
    method: 'POST',
    path: `stock/products/${String(productId)}/${ACTION_PATHS[action]}`,
    body: { type: 'json', value: defined(body) },
    schema: bookingResultSchema,
  };
}

export function purchase(productId: number, input: PurchaseInput): ApiRequest<BookingResult> {
  return booking('purchase', productId, {
    amount: input.amount,
    best_before_date: input.dueDate,
    price: input.price,
    location_id: input.locationId,
    shopping_location_id: input.shoppingLocationId,
    note: input.note,
  });
}

export function consume(productId: number, input: ConsumeInput): ApiRequest<BookingResult> {
  return booking('consume', productId, {
    amount: input.amount,
    spoiled: input.spoiled ?? false,
    location_id: input.locationId,
    stock_entry_id: input.stockEntryId,
  });
}

export function open(productId: number, input: OpenInput): ApiRequest<BookingResult> {
  return booking('open', productId, {
    amount: input.amount,
    stock_entry_id: input.stockEntryId,
  });
}

export function transfer(productId: number, input: TransferInput): ApiRequest<BookingResult> {
  return booking('transfer', productId, {
    amount: input.amount,
    location_id_from: input.fromLocationId,
    location_id_to: input.toLocationId,
    stock_entry_id: input.stockEntryId,
  });
}

export function inventory(productId: number, input: InventoryInput): ApiRequest<BookingResult> {
  return booking('inventory', productId, {
    new_amount: input.newAmount,
    best_before_date: input.dueDate,
    location_id: input.locationId,
    price: input.price,
  });
}

export function undoTransaction(transactionId: string): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'POST',
    path: `stock/transactions/${encodeURIComponent(transactionId)}/undo`,
    schema: v.null(),
  };
}

export function undoBooking(bookingId: number): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'POST',
    path: `stock/bookings/${String(bookingId)}/undo`,
    schema: v.null(),
  };
}

const INSUFFICIENT_MESSAGES: Readonly<Partial<Record<BookingAction, RegExp>>> = {
  consume: /^Amount to be consumed cannot be > current stock amount/,
  open: /^Amount to be opened cannot be > current unopened stock amount/,
  transfer: /^Amount to be transferred cannot be > current stock amount at the source location/,
};

export type InsufficientStockError = ApiErrorContext & {
  readonly kind: 'InsufficientStock';
  readonly message: string;
  readonly productId: number;
  readonly available: number;
};

export type BookingError = ApiError | InsufficientStockError;

export type BookingOutcome =
  | { readonly ok: true; readonly value: BookingResult }
  | { readonly ok: false; readonly error: BookingError };

export interface BookingCommand {
  readonly action: BookingAction;
  readonly productId: number;
  readonly request: ApiRequest<BookingResult>;
  readonly locationId?: number;
}

export function bookingCommand(
  action: 'purchase',
  productId: number,
  input: PurchaseInput,
): BookingCommand;
export function bookingCommand(
  action: 'consume',
  productId: number,
  input: ConsumeInput,
): BookingCommand;
export function bookingCommand(action: 'open', productId: number, input: OpenInput): BookingCommand;
export function bookingCommand(
  action: 'transfer',
  productId: number,
  input: TransferInput,
): BookingCommand;
export function bookingCommand(
  action: 'inventory',
  productId: number,
  input: InventoryInput,
): BookingCommand;
export function bookingCommand(
  action: BookingAction,
  productId: number,
  input: PurchaseInput | ConsumeInput | OpenInput | TransferInput | InventoryInput,
): BookingCommand {
  const builders = { purchase, consume, open, transfer, inventory } as const;
  const build = builders[action] as (id: number, value: typeof input) => ApiRequest<BookingResult>;
  const locationId =
    'fromLocationId' in input
      ? input.fromLocationId
      : 'locationId' in input
        ? input.locationId
        : undefined;
  return {
    action,
    productId,
    request: build(productId, input),
    ...(locationId === undefined ? {} : { locationId }),
  };
}

export async function sendBooking(
  api: ApiRequester,
  command: BookingCommand,
): Promise<BookingOutcome> {
  const result = await api.request(command.request);
  if (result.ok || result.error.kind !== 'Validation') {
    return result;
  }
  const pattern = INSUFFICIENT_MESSAGES[command.action];
  if (!pattern?.test(result.error.message)) {
    return result;
  }
  const available = await availableAmount(api, command);
  if (available === null) {
    return result;
  }
  const { service, method, path } = result.error;
  return {
    ok: false,
    error: {
      kind: 'InsufficientStock',
      message: result.error.message,
      productId: command.productId,
      available,
      service,
      method,
      path,
    },
  };
}

async function availableAmount(api: ApiRequester, command: BookingCommand): Promise<number | null> {
  if (command.locationId !== undefined) {
    const locations = await api.request(getProductLocations(command.productId));
    if (!locations.ok) {
      return null;
    }
    return locations.value
      .filter((location) => location.locationId === command.locationId)
      .reduce((sum, location) => sum + location.amount, 0);
  }
  const details = await api.request(getProductDetails(command.productId));
  if (!details.ok) {
    return null;
  }
  return command.action === 'open'
    ? details.value.stockAmount - details.value.stockAmountOpened
    : details.value.stockAmount;
}
