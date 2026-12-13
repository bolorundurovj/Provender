import { type ProductBarcode } from '../../api/grocy/master-data';
import { type ProductDetails, type StockEntry } from '../../api/grocy/stock.models';
import { addDays } from '../../api/grocy/stock-status';
import { formatAmount, formatDueDate, relativeDue, type UnitName } from '../../core/stock/format';

export type DueTone = 'expired' | 'overdue' | 'dueSoon' | null;

export interface EntryView {
  readonly entry: StockEntry;
  readonly amountText: string;
  readonly opened: boolean;
  readonly dueText: string;
  readonly dueTone: DueTone;
  readonly location: string;
  readonly priceText: string;
}

export interface Fact {
  readonly label: string;
  readonly value: string;
}

export interface ViewContext {
  readonly units: ReadonlyMap<number, UnitName>;
  readonly locations: ReadonlyMap<number, string>;
  readonly groups: ReadonlyMap<number, string>;
  readonly stores: ReadonlyMap<number, string>;
  readonly money: (value: number) => string;
  readonly now: Date;
  readonly today: string;
  readonly dueSoonDays: number;
}

function stockUnit(details: ProductDetails): UnitName {
  return details.quantityUnitStock;
}

export function openedText(details: ProductDetails, context: ViewContext): string {
  const product = details.product;
  const parts = [
    details.stockAmountOpened > 0
      ? `${formatAmount(details.stockAmountOpened, undefined)} opened`
      : null,
    product.productGroupId === null ? null : (context.groups.get(product.productGroupId) ?? null),
    context.locations.get(product.locationId) ?? null,
  ];
  return parts.filter((part) => part !== null).join(' · ');
}

function dueTone(date: string | null, details: ProductDetails, context: ViewContext): DueTone {
  if (date === null) {
    return null;
  }
  if (date < context.today) {
    return details.product.dueType === 'expiration' ? 'expired' : 'overdue';
  }
  return date <= addDays(context.today, context.dueSoonDays) ? 'dueSoon' : null;
}

export function entryViews(
  entries: readonly StockEntry[],
  details: ProductDetails,
  context: ViewContext,
): readonly EntryView[] {
  const unit = stockUnit(details);
  const kind = details.product.dueType === 'expiration' ? 'Expires' : 'Best before';
  return entries.map((entry) => {
    const relative = relativeDue(entry.dueDate, context.today);
    const location =
      entry.locationId === null ? '' : (context.locations.get(entry.locationId) ?? '');
    return {
      entry,
      amountText: formatAmount(entry.amount, unit),
      opened: entry.open,
      dueText:
        entry.dueDate === null
          ? 'Never overdue'
          : `${kind} ${formatDueDate(entry.dueDate, context.now)}${relative ? ` · ${relative}` : ''}`,
      dueTone: dueTone(entry.dueDate, details, context),
      location,
      priceText: entry.price === null ? '' : `${context.money(entry.price)} per ${unit.name}`,
    };
  });
}

function days(count: number, none: string): string {
  if (count < 0) {
    return 'Never overdue';
  }
  return count === 0 ? none : `${String(count)} ${count === 1 ? 'day' : 'days'}`;
}

export function productFacts(details: ProductDetails, context: ViewContext): readonly Fact[] {
  const product = details.product;
  const unit = stockUnit(details);
  const store = (id: number | null): string | null =>
    id === null ? null : (context.stores.get(id) ?? null);
  const lastStore = store(details.lastShoppingLocationId);
  return [
    {
      label: 'Product group',
      value:
        product.productGroupId === null
          ? 'None'
          : (context.groups.get(product.productGroupId) ?? 'None'),
    },
    { label: 'Default location', value: context.locations.get(product.locationId) ?? '' },
    {
      label: 'Min. stock amount',
      value: product.minStockAmount > 0 ? formatAmount(product.minStockAmount, unit) : 'None',
    },
    { label: 'Quantity unit', value: `${unit.name} / ${unit.namePlural ?? unit.name}` },
    {
      label: 'Due date type',
      value: product.dueType === 'expiration' ? 'Expiration date' : 'Best before date',
    },
    { label: 'Default due days', value: days(product.defaultDueDays, '0 days') },
    { label: 'Due days after opening', value: days(product.defaultDueDaysAfterOpen, 'Unchanged') },
    {
      label: 'Last price',
      value:
        details.lastPrice === null
          ? 'None'
          : `${context.money(details.lastPrice)}${lastStore ? ` at ${lastStore}` : ''}`,
    },
    { label: 'Stock value', value: context.money(details.stockValue) },
    { label: 'Default store', value: store(details.defaultShoppingLocationId) ?? 'None' },
  ];
}

export function barcodeNote(
  barcode: ProductBarcode,
  context: ViewContext,
  details: ProductDetails,
): string {
  if (barcode.amount !== null) {
    const unit =
      barcode.quantityUnitId === null
        ? stockUnit(details)
        : (context.units.get(barcode.quantityUnitId) ?? stockUnit(details));
    return `Amount ${formatAmount(barcode.amount, unit)}`;
  }
  return barcode.note ?? '';
}
