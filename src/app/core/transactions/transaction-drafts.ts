import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type ApiError } from '../../api/core/api-error';
import { bookingCommand } from '../../api/grocy/bookings';
import { locations, stores } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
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

export type SubmitResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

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
    const opened =
      details.stockAmountOpened > 0
        ? ` (${formatAmount(details.stockAmountOpened, undefined)} opened)`
        : '';
    this.name = product.name;
    this.title = `Purchase · ${product.name}`;
    this.unitName = details.quantityUnitStock.name;
    this.stockText = `In stock: ${formatAmount(details.stockAmount, details.quantityUnitStock)}${opened}${
      location ? ` · default location ${location}` : ''
    }`;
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
    const unit = this.details.quantityUnitStock;
    return amount === 1 ? unit.name : (unit.namePlural ?? unit.name);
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
      expectedAmount: details.stockAmount,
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
