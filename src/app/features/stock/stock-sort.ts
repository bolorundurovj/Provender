import {
  type AttentionStatus,
  type StockFilters,
  type StockRow,
  filterRows,
} from '../../core/stock/stock-selectors';

export interface StatusChip {
  readonly status: AttentionStatus | null;
  readonly label: string;
  readonly count: number;
}

export function statusChips(
  rows: readonly StockRow[],
  filters: StockFilters,
  counts: Readonly<Record<AttentionStatus, number>>,
): readonly StatusChip[] {
  return [
    { status: null, label: 'All', count: filterRows(rows, { ...filters, status: null }).length },
    { status: 'dueSoon', label: 'Due soon', count: counts.dueSoon },
    { status: 'overdue', label: 'Overdue', count: counts.overdue },
    { status: 'expired', label: 'Expired', count: counts.expired },
    { status: 'belowMin', label: 'Below min. stock', count: counts.belowMin },
  ];
}

export type SortColumn = 'product' | 'amount' | 'due' | 'value';
export type SortDirection = 'ascending' | 'descending';

export interface StockSort {
  readonly column: SortColumn;
  readonly direction: SortDirection;
}

export const DEFAULT_SORT: StockSort = { column: 'product', direction: 'ascending' };

const NO_DUE_DATE = '9999-12-31';

function compare(a: StockRow, b: StockRow, column: SortColumn): number {
  switch (column) {
    case 'product':
      return a.item.product.name.localeCompare(b.item.product.name);
    case 'amount':
      return a.item.amount - b.item.amount;
    case 'due':
      return (a.item.nextDueDate ?? NO_DUE_DATE).localeCompare(b.item.nextDueDate ?? NO_DUE_DATE);
    case 'value':
      return a.item.value - b.item.value;
  }
}

export function sortRows(rows: readonly StockRow[], sort: StockSort): readonly StockRow[] {
  const sign = sort.direction === 'ascending' ? 1 : -1;
  return [...rows].sort(
    (a, b) =>
      sign * compare(a, b, sort.column) || a.item.product.name.localeCompare(b.item.product.name),
  );
}

const STATUS_RANK: Readonly<Record<StockRow['status'], number>> = {
  expired: 0,
  overdue: 1,
  dueSoon: 2,
  belowMin: 3,
  ok: 4,
};

// Android board order: products that need attention first, most urgent first, then by name.
export function sortByStatus(rows: readonly StockRow[]): readonly StockRow[] {
  return [...rows].sort(
    (a, b) =>
      STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      a.item.product.name.localeCompare(b.item.product.name),
  );
}

export function nextSort(current: StockSort, column: SortColumn): StockSort {
  if (current.column !== column) {
    return { column, direction: 'ascending' };
  }
  return {
    column,
    direction: current.direction === 'ascending' ? 'descending' : 'ascending',
  };
}

export function formatMoney(value: number, currency: string | null): string {
  return currency
    ? new Intl.NumberFormat('en-GB', {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
      }).format(value)
    : value.toFixed(2);
}
