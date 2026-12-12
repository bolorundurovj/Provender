import * as v from 'valibot';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import { getStock } from '../../api/grocy/stock';
import { stockRows } from '../../core/stock/stock-selectors';
import { DEFAULT_SORT, formatDueDate, formatMoney, nextSort, sortRows } from './stock-sort';

const rows = stockRows(
  v.parse(getStock().schema, stockFixture.response.body),
  null,
  '2026-12-12',
  5,
);
const names = (list: typeof rows): string[] => list.map((row) => row.item.product.name);

describe('stock sorting', () => {
  it('sorts by product name, amount, due date and value in both directions', () => {
    expect(names(sortRows(rows, DEFAULT_SORT))).toEqual([
      'Bread',
      'Eggs',
      'Frozen peas',
      'Greek yoghurt',
      'Milk',
    ]);
    expect(names(sortRows(rows, { column: 'amount', direction: 'descending' }))).toEqual([
      'Frozen peas',
      'Eggs',
      'Greek yoghurt',
      'Bread',
      'Milk',
    ]);
    expect(names(sortRows(rows, { column: 'due', direction: 'ascending' }))[0]).toBe('Milk');
    const undated = rows.map((row) =>
      row.item.productId === 1 ? { ...row, item: { ...row.item, nextDueDate: null } } : row,
    );
    expect(names(sortRows(undated, { column: 'due', direction: 'ascending' })).at(-1)).toBe('Milk');
    expect(names(sortRows(rows, { column: 'value', direction: 'ascending' }))[0]).toBe('Bread');
  });

  it('toggles the direction on the same column and starts ascending on a new one', () => {
    const descending = nextSort(DEFAULT_SORT, 'product');
    expect(descending).toEqual({ column: 'product', direction: 'descending' });
    expect(nextSort(descending, 'product').direction).toBe('ascending');
    expect(nextSort(descending, 'value')).toEqual({ column: 'value', direction: 'ascending' });
  });

  it('formats due dates near and far and missing ones', () => {
    const today = new Date(2026, 11, 12);
    expect(formatDueDate('2026-12-14', today)).toBe('Mon 14 Dec');
    expect(formatDueDate('2027-06-01', today)).toBe('Jun 2027');
    expect(formatDueDate(null, today)).toBe('—');
  });

  it('formats values in the Grocy currency with tabular-friendly digits', () => {
    expect(formatMoney(1.5, 'USD')).toBe('$1.50');
    expect(formatMoney(3, 'EUR')).toBe('€3.00');
    expect(formatMoney(3, null)).toBe('3.00');
  });
});
