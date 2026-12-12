import { type ProductRecord } from '../../api/grocy/master-data';
import { type MissingProduct, type StockItem } from '../../api/grocy/stock.models';
import { localIsoDate } from '../../core/clock/clock';
import { formatAmount, formatDueDate, relativeDue, type UnitName } from '../../core/stock/format';
import { type AttentionStatus, type StockRow } from '../../core/stock/stock-selectors';

export const STATUS_TITLES: Readonly<Record<AttentionStatus, string>> = {
  expired: 'Expired',
  overdue: 'Overdue',
  dueSoon: 'Due soon',
  belowMin: 'Below min. stock amount',
};

export function statusSubtitle(status: AttentionStatus, dueSoonDays: number): string {
  switch (status) {
    case 'expired':
      return 'Past their expiration date. Consume them as spoiled, or correct the date if they are still safe.';
    case 'overdue':
      return 'Past their best before date. Usually still usable after a check.';
    case 'dueSoon':
      return `Due within the next ${String(dueSoonDays)} days.`;
    case 'belowMin':
      return 'Stock is below the min. stock amount set on the product.';
  }
}

export interface StatusRow {
  readonly productId: number;
  readonly name: string;
  readonly amountText: string;
  readonly detail: string;
  readonly item: StockItem | null;
  readonly missingAmount: number;
  readonly onList: boolean;
}

export interface StatusSources {
  readonly rows: readonly StockRow[];
  readonly belowMin: readonly MissingProduct[];
  readonly products: ReadonlyMap<number, ProductRecord>;
  readonly units: ReadonlyMap<number, UnitName>;
  readonly locations: ReadonlyMap<number, string>;
  readonly listed: ReadonlySet<number>;
  readonly now: Date;
}

function place(amount: number, unitId: number, locationId: number, sources: StatusSources): string {
  const location = sources.locations.get(locationId);
  const amountText = formatAmount(amount, sources.units.get(unitId));
  return location ? `${amountText} · ${location}` : amountText;
}

export function statusRows(status: AttentionStatus, sources: StatusSources): readonly StatusRow[] {
  if (status === 'belowMin') {
    return sources.belowMin.map((missing) => {
      const product = sources.products.get(missing.productId);
      const min = product?.minStockAmount ?? missing.amountMissing;
      const amount = Math.max(0, min - missing.amountMissing);
      const onList = sources.listed.has(missing.productId);
      return {
        productId: missing.productId,
        name: missing.name,
        amountText: product
          ? place(amount, product.quantityUnitStockId, product.locationId, sources)
          : formatAmount(amount, undefined),
        detail: `${formatAmount(amount, undefined)} of ${formatAmount(min, undefined)} · ${
          onList ? 'On the shopping list' : 'Not on the shopping list'
        }`,
        item: null,
        missingAmount: Math.max(1, missing.amountMissing),
        onList,
      };
    });
  }
  const today = localIsoDate(sources.now);
  return sources.rows
    .filter((row) => row.status === status)
    .sort((a, b) => (a.item.nextDueDate ?? '').localeCompare(b.item.nextDueDate ?? ''))
    .map(({ item }) => {
      const relative = relativeDue(item.nextDueDate, today);
      const kind = item.product.dueType === 'expiration' ? 'Expires' : 'Best before';
      return {
        productId: item.productId,
        name: item.product.name,
        amountText: place(
          item.amount,
          item.product.quantityUnitStockId,
          item.product.locationId,
          sources,
        ),
        detail: `${kind} ${formatDueDate(item.nextDueDate, sources.now)}${
          relative ? ` · ${relative}` : ''
        }`,
        item,
        missingAmount: 0,
        onList: sources.listed.has(item.productId),
      };
    });
}
