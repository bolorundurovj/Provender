import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type ApiError } from '../../api/core/api-error';
import { bookingCommand } from '../../api/grocy/bookings';
import { locations, stores } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import { getProductLocations } from '../../api/grocy/stock';
import { NEVER_DUE_DATE, type ProductDetails } from '../../api/grocy/stock.models';
import { addDays } from '../../api/grocy/stock-status';
import { CLOCK, localIsoDate } from '../clock/clock';
import { formatAmount, formatDueDate } from '../stock/format';
import { StockStore } from '../stock/stock.store';
import { BookingNotices } from './booking-notices';
import { TransactionCoordinator } from './transaction-coordinator';

export interface Choice {
  readonly id: number;
  readonly label: string;
}

export interface DueChoice {
  readonly label: string;
  readonly date: string;
}

export interface PurchaseValues {
  readonly amount: number;
  readonly dueDate: string;
  readonly price: number | null;
  readonly storeId: number | null;
  readonly locationId: number;
}

export type SubmitResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string; readonly available?: number };

export interface ConsumeValues {
  readonly amount: number;
  readonly locationId: number | null;
  readonly spoiled: boolean;
}

export interface LocationStock extends Choice {
  readonly name: string;
  readonly available: number;
}

export interface AmountCheck {
  readonly error: string | null;
  readonly hint: string | null;
}

function stockText(details: ProductDetails, location: string): string {
  const opened =
    details.stockAmountOpened > 0
      ? ` (${formatAmount(details.stockAmountOpened, undefined)} opened)`
      : '';
  return `In stock: ${formatAmount(details.stockAmount, details.quantityUnitStock)}${opened}${
    location ? ` · default location ${location}` : ''
  }`;
}

function unitFor(details: ProductDetails, amount: number): string {
  const unit = details.quantityUnitStock;
  return amount === 1 ? unit.name : (unit.namePlural ?? unit.name);
}

// Consume with an explicit amount, location and the spoiled flag (R-TX-1, R-TX-4), or mark an
// amount as opened when kind is 'open'.
export class ConsumeDraft {
  readonly title: string;
  readonly name: string;
  readonly stockText: string;
  readonly defaults: ConsumeValues;

  constructor(
    readonly kind: 'consume' | 'open',
    readonly details: ProductDetails,
    readonly locations: readonly LocationStock[],
    defaultLocation: string,
    private readonly book: (values: ConsumeValues, label: string) => Promise<SubmitResult>,
  ) {
    const product = details.product;
    this.name = product.name;
    this.title = `${kind === 'consume' ? 'Consume' : 'Mark as opened'} · ${product.name}`;
    this.stockText = stockText(details, defaultLocation);
    this.defaults = {
      amount: kind === 'consume' ? product.quickConsumeAmount : product.quickOpenAmount,
      locationId: null,
      spoiled: false,
    };
  }

  unitFor(amount: number): string {
    return unitFor(this.details, amount);
  }

  amountText(amount: number): string {
    return formatAmount(amount, this.details.quantityUnitStock);
  }

  saveLabel(amount: number): string {
    return this.kind === 'consume' ? `Consume ${this.amountText(amount)}` : 'Mark as opened';
  }

  available(locationId: number | null): number {
    if (this.kind === 'open') {
      return this.details.stockAmount - this.details.stockAmountOpened;
    }
    return locationId === null
      ? this.details.stockAmount
      : (this.locations.find((choice) => choice.id === locationId)?.available ?? 0);
  }

  check(values: ConsumeValues): AmountCheck {
    const available = this.available(values.locationId);
    const place =
      values.locationId === null
        ? ''
        : ` at ${this.locations.find((choice) => choice.id === values.locationId)?.name ?? ''}`;
    if (this.kind === 'open') {
      return values.amount > available
        ? { error: `Only ${this.amountText(available)} unopened in stock.`, hint: null }
        : { error: null, hint: `${this.amountText(available)} unopened` };
    }
    return values.amount > available
      ? { error: `Only ${this.amountText(available)} in stock${place}.`, hint: null }
      : { error: null, hint: `${this.amountText(available)} available${place}` };
  }

  // States S3: Grocy had less than the user entered.
  insufficient(entered: number, available: number): { title: string; body: string } {
    const inStock = this.amountText(available);
    return {
      title: `Only ${inStock} of ${this.name} in stock`,
      body: `You entered ${formatAmount(entered, undefined)}. Consume the ${inStock} in stock, or use Inventory if the stock amount is wrong.`,
    };
  }

  submit(values: ConsumeValues): Promise<SubmitResult> {
    if (!(values.amount > 0)) {
      return Promise.resolve({ ok: false, message: 'Enter an amount greater than 0.' });
    }
    return this.book(values, this.saveLabel(values.amount));
  }
}

// Everything the Purchase dialog shows before the user changes anything (P4, R-TX-1): Grocy's
// product defaults and last price, and the stores and locations to choose from.
export class PurchaseDraft {
  readonly title: string;
  readonly name: string;
  readonly unitName: string;
  readonly stockText: string;
  readonly defaultDueText: string;
  readonly dueChoices: readonly DueChoice[];
  readonly defaults: PurchaseValues;

  constructor(
    readonly details: ProductDetails,
    readonly stores: readonly Choice[],
    readonly locations: readonly Choice[],
    now: Date,
    private readonly book: (values: PurchaseValues, label: string) => Promise<SubmitResult>,
  ) {
    const product = details.product;
    const today = localIsoDate(now);
    const location = locations.find((choice) => choice.id === product.locationId)?.label ?? '';
    this.name = product.name;
    this.title = `Purchase · ${product.name}`;
    this.unitName = details.quantityUnitStock.name;
    this.stockText = stockText(details, location);
    const never = product.defaultDueDays < 0;
    const due = never ? NEVER_DUE_DATE : addDays(today, product.defaultDueDays);
    this.defaultDueText = never
      ? 'never overdue'
      : `${String(product.defaultDueDays)} ${product.defaultDueDays === 1 ? 'day' : 'days'} after purchase`;
    const later = addDays(today, product.defaultDueDays + 3);
    this.dueChoices = never
      ? [{ label: 'Never overdue', date: NEVER_DUE_DATE }]
      : [
          { label: formatDueDate(due, now), date: due },
          { label: formatDueDate(later, now), date: later },
          { label: 'Never overdue', date: NEVER_DUE_DATE },
        ];
    this.defaults = {
      amount: 1,
      dueDate: due,
      price: details.lastPrice,
      storeId: product.shoppingLocationId ?? details.defaultShoppingLocationId,
      locationId: product.locationId,
    };
  }

  unitFor(amount: number): string {
    return unitFor(this.details, amount);
  }

  amountText(amount: number): string {
    return formatAmount(amount, this.details.quantityUnitStock);
  }

  saveLabel(amount: number): string {
    return `Purchase ${this.amountText(amount)}`;
  }

  submit(values: PurchaseValues): Promise<SubmitResult> {
    if (!(values.amount > 0)) {
      return Promise.resolve({ ok: false, message: 'Enter an amount greater than 0.' });
    }
    return this.book(values, this.saveLabel(values.amount));
  }
}

@Injectable({ providedIn: 'root' })
export class TransactionDrafts {
  private readonly api = inject(Api);
  private readonly stock = inject(StockStore);
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly notices = inject(BookingNotices);
  private readonly now = inject(CLOCK);

  async purchase(productId: number): Promise<PurchaseDraft | ApiError> {
    const [details, storeList, locationList] = await Promise.all([
      this.stock.loadProduct(productId),
      this.api.request(listObjects(stores)),
      this.api.request(listObjects(locations)),
    ]);
    if (!details) {
      return this.missing(productId);
    }
    const choices = (result: typeof storeList): Choice[] =>
      result.ok ? result.value.map((item) => ({ id: item.id, label: item.name })) : [];
    return new PurchaseDraft(
      details,
      choices(storeList),
      choices(locationList),
      this.now(),
      (values, label) => this.bookPurchase(details, values, label),
    );
  }

  async consume(
    productId: number,
    kind: 'consume' | 'open' = 'consume',
  ): Promise<ConsumeDraft | ApiError> {
    const [details, places] = await Promise.all([
      this.stock.loadProduct(productId),
      this.api.request(getProductLocations(productId)),
    ]);
    if (!details) {
      return this.missing(productId);
    }
    const locations: LocationStock[] = (places.ok ? places.value : [])
      .filter((place) => place.amount > 0)
      .map((place) => ({
        id: place.locationId,
        name: place.locationName,
        label: `${place.locationName} (${formatAmount(place.amount, undefined)})`,
        available: place.amount,
      }));
    return new ConsumeDraft(
      kind,
      details,
      locations,
      this.stock.locations().get(details.product.locationId) ?? details.locationName ?? '',
      (values, label) => this.bookConsume(kind, details, values, label),
    );
  }

  private missing(productId: number): ApiError {
    return (
      this.stock.error() ?? {
        kind: 'NotFound',
        message: 'This product does not exist in Grocy.',
        service: 'grocy',
        method: 'GET',
        path: `stock/products/${String(productId)}`,
      }
    );
  }

  private async bookConsume(
    kind: 'consume' | 'open',
    details: ProductDetails,
    values: ConsumeValues,
    label: string,
  ): Promise<SubmitResult> {
    const product = details.product;
    const command =
      kind === 'consume'
        ? bookingCommand('consume', product.id, {
            amount: values.amount,
            spoiled: values.spoiled,
            ...(values.locationId === null ? {} : { locationId: values.locationId }),
          })
        : bookingCommand('open', product.id, { amount: values.amount });
    const outcome = await this.coordinator.book({
      command,
      label,
      expectedAmount: this.stock.details().get(product.id)?.stockAmount ?? details.stockAmount,
    });
    if (outcome.status === 'duplicate') {
      return { ok: false, message: 'This booking is already being saved.' };
    }
    const amount = formatAmount(values.amount, details.quantityUnitStock);
    if (outcome.status === 'saved') {
      this.notices.saved(
        kind === 'consume'
          ? `Consumed ${amount} of ${product.name}${values.spoiled ? ' (spoiled)' : ''}`
          : `Marked ${amount} of ${product.name} as opened`,
        outcome,
      );
      return { ok: true };
    }
    if (outcome.status === 'failed' && outcome.error.kind === 'InsufficientStock') {
      await this.stock.refreshProduct(product.id);
      return { ok: false, message: outcome.error.message, available: outcome.error.available };
    }
    return {
      ok: false,
      message: this.notices.problem(outcome, product.name, label) ?? `“${label}” was not saved.`,
    };
  }

  private async bookPurchase(
    details: ProductDetails,
    values: PurchaseValues,
    label: string,
  ): Promise<SubmitResult> {
    const product = details.product;
    const outcome = await this.coordinator.book({
      command: bookingCommand('purchase', product.id, {
        amount: values.amount,
        dueDate: values.dueDate,
        locationId: values.locationId,
        ...(values.price === null ? {} : { price: values.price }),
        ...(values.storeId === null ? {} : { shoppingLocationId: values.storeId }),
      }),
      label,
      expectedAmount: this.stock.details().get(product.id)?.stockAmount ?? details.stockAmount,
    });
    if (outcome.status === 'duplicate') {
      return { ok: false, message: 'This purchase is already being saved.' };
    }
    if (outcome.status === 'saved') {
      const amount = formatAmount(values.amount, details.quantityUnitStock);
      this.notices.saved(`Purchased ${amount} of ${product.name}`, outcome);
      return { ok: true };
    }
    return {
      ok: false,
      message: this.notices.problem(outcome, product.name, label) ?? `“${label}” was not saved.`,
    };
  }
}
