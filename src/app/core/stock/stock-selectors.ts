import { type StockItem, type VolatileStock } from '../../api/grocy/stock.models';
import { type StockStatus, addDays, stockStatus } from '../../api/grocy/stock-status';
import { formatAmount, relativeDue } from './format';

export type AttentionStatus = Exclude<StockStatus, 'ok'>;

export interface StockRow {
  readonly item: StockItem;
  readonly status: StockStatus;
}

export interface StatusCounts {
  readonly expired: number;
  readonly overdue: number;
  readonly dueSoon: number;
  readonly belowMin: number;
}

export type StatusFilter = AttentionStatus | 'attention';

export interface StockFilters {
  readonly text: string;
  readonly status: StatusFilter | null;
  readonly locationId: number | null;
  readonly productIdsAtLocation?: ReadonlySet<number>;
}

export interface StockGroup {
  readonly groupId: number | null;
  readonly name: string;
  readonly rows: readonly StockRow[];
}

const ATTENTION: ReadonlySet<StockStatus> = new Set(['expired', 'overdue', 'dueSoon']);

export const NO_FILTERS: StockFilters = { text: '', status: null, locationId: null };

export const UNGROUPED = 'Other products';

export function statusCounts(volatile: VolatileStock | null): StatusCounts {
  return {
    expired: volatile?.expired.length ?? 0,
    overdue: volatile?.overdue.length ?? 0,
    dueSoon: volatile?.dueSoon.length ?? 0,
    belowMin: volatile?.belowMin.length ?? 0,
  };
}

export function stockRows(
  items: readonly StockItem[],
  volatile: VolatileStock | null,
  today: string,
  dueSoonDays: number,
): readonly StockRow[] {
  const belowMin = new Set(volatile?.belowMin.map((product) => product.productId) ?? []);
  return items.map((item) => ({
    item,
    status: stockStatus(
      {
        nextDueDate: item.nextDueDate,
        dueType: item.product.dueType,
        belowMin: belowMin.has(item.productId),
      },
      today,
      dueSoonDays,
    ),
  }));
}

export function filterRows(rows: readonly StockRow[], filters: StockFilters): readonly StockRow[] {
  const text = filters.text.trim().toLocaleLowerCase();
  return rows.filter(
    (row) =>
      (text === '' || row.item.product.name.toLocaleLowerCase().includes(text)) &&
      (filters.status === null ||
        row.status === filters.status ||
        (filters.status === 'attention' && ATTENTION.has(row.status))) &&
      (filters.locationId === null ||
        (filters.productIdsAtLocation?.has(row.item.productId) ??
          row.item.product.locationId === filters.locationId)),
  );
}

export function countByStatus(rows: readonly StockRow[]): StatusCounts {
  const count = (status: AttentionStatus): number =>
    rows.filter((row) => row.status === status).length;
  return {
    expired: count('expired'),
    overdue: count('overdue'),
    dueSoon: count('dueSoon'),
    belowMin: count('belowMin'),
  };
}

export function groupRows(
  rows: readonly StockRow[],
  groupNames: ReadonlyMap<number, string>,
): readonly StockGroup[] {
  const groups = new Map<number | null, StockRow[]>();
  for (const row of rows) {
    const id = row.item.product.productGroupId;
    const key = id !== null && groupNames.has(id) ? id : null;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.entries()]
    .map(([groupId, groupRowsList]) => ({
      groupId,
      name: groupId === null ? UNGROUPED : (groupNames.get(groupId) ?? UNGROUPED),
      rows: [...groupRowsList].sort((a, b) =>
        a.item.product.name.localeCompare(b.item.product.name),
      ),
    }))
    .sort((a, b) =>
      a.groupId === null ? 1 : b.groupId === null ? -1 : a.name.localeCompare(b.name),
    );
}

// Grocy treats due_soon_days=0 as 5, so the due soon group is limited here as well.
export function limitDueSoon(
  volatile: VolatileStock | null,
  today: string,
  dueSoonDays: number,
): VolatileStock | null {
  if (!volatile) {
    return null;
  }
  const last = addDays(today, dueSoonDays);
  return {
    ...volatile,
    dueSoon: volatile.dueSoon.filter(
      (item) => item.nextDueDate !== null && item.nextDueDate <= last,
    ),
  };
}

// Detail shown after the status label: "2 of 6" below min. stock, otherwise how far the due date is.
export function statusDetail(row: StockRow, today: string): string | null {
  if (row.status === 'belowMin') {
    const min = row.item.product.minStockAmount;
    return `${formatAmount(row.item.amount, undefined)} of ${formatAmount(min, undefined)}`;
  }
  return relativeDue(row.item.nextDueDate, today) || null;
}
