import { type StockRow } from '../../core/stock/stock-selectors';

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

export function nextSort(current: StockSort, column: SortColumn): StockSort {
  if (current.column !== column) {
    return { column, direction: 'ascending' };
  }
  return {
    column,
    direction: current.direction === 'ascending' ? 'descending' : 'ascending',
  };
}

export function formatDueDate(date: string | null, today: Date): string {
  if (!date) {
    return '—';
  }
  const value = new Date(`${date}T00:00:00`);
  const days = Math.abs(value.getTime() - today.getTime()) / 86_400_000;
  return days > 120
    ? value.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
    : value.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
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
