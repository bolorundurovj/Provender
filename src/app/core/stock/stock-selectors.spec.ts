import * as v from 'valibot';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import volatileFixture from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import { getStock, getVolatileStock } from '../../api/grocy/stock';
import {
  NO_FILTERS,
  UNGROUPED,
  countByStatus,
  filterRows,
  groupRows,
  limitDueSoon,
  statusCounts,
  stockRows,
} from './stock-selectors';

const RECORDED_ON = '2026-12-12';
const items = v.parse(getStock().schema, stockFixture.response.body);
const volatile = v.parse(getVolatileStock(5).schema, volatileFixture.response.body);
const groups = new Map(groupsFixture.response.body.map((group) => [group.id, group.name]));
const rows = stockRows(items, volatile, RECORDED_ON, 5);
const names = (list: readonly { item: { product: { name: string } } }[]): string[] =>
  list.map((row) => row.item.product.name);

describe('stock selectors', () => {
  it('counts the four attention groups from /stock/volatile without double counting', () => {
    expect(statusCounts(volatile)).toEqual({ expired: 1, overdue: 1, dueSoon: 1, belowMin: 1 });
    expect(statusCounts(null)).toEqual({ expired: 0, overdue: 0, dueSoon: 0, belowMin: 0 });
  });

  it('gives each product in stock one status', () => {
    expect(Object.fromEntries(rows.map((row) => [row.item.product.name, row.status]))).toEqual({
      Milk: 'expired',
      Bread: 'overdue',
      'Greek yoghurt': 'dueSoon',
      Eggs: 'belowMin',
      'Frozen peas': 'ok',
    });
    expect(countByStatus(rows)).toEqual({ expired: 1, overdue: 1, dueSoon: 1, belowMin: 1 });
    expect(stockRows(items, null, RECORDED_ON, 5).find((r) => r.item.productId === 4)?.status).toBe(
      'ok',
    );
  });

  it('filters by text, status and location and combines them', () => {
    expect(names(filterRows(rows, NO_FILTERS))).toHaveLength(5);
    expect(names(filterRows(rows, { ...NO_FILTERS, text: '  GREEK ' }))).toEqual(['Greek yoghurt']);
    expect(names(filterRows(rows, { ...NO_FILTERS, status: 'expired' }))).toEqual(['Milk']);
    expect(names(filterRows(rows, { ...NO_FILTERS, locationId: 2 }))).toEqual([
      'Milk',
      'Greek yoghurt',
      'Eggs',
    ]);
    expect(names(filterRows(rows, { text: 'e', status: 'belowMin', locationId: 2 }))).toEqual([
      'Eggs',
    ]);
    expect(filterRows(rows, { text: 'e', status: 'overdue', locationId: 2 })).toEqual([]);
    expect(names(filterRows(rows, { ...NO_FILTERS, status: 'attention' }))).toEqual([
      'Milk',
      'Bread',
      'Greek yoghurt',
    ]);
  });

  it('groups by product group name with products sorted and unknown groups last', () => {
    const grouped = groupRows(rows, groups);
    expect(grouped.map((group) => [group.name, names(group.rows)])).toEqual([
      ['Bakery', ['Bread']],
      ['Dairy', ['Eggs', 'Greek yoghurt', 'Milk']],
      ['Frozen', ['Frozen peas']],
    ]);
    const orphan = rows.map((row) =>
      row.item.productId === 5
        ? { ...row, item: { ...row.item, product: { ...row.item.product, productGroupId: null } } }
        : row,
    );
    const withOrphan = groupRows(orphan, new Map([...groups].filter(([id]) => id !== 2)));
    expect(withOrphan.map((group) => group.name)).toEqual(['Dairy', UNGROUPED]);
    expect(names(withOrphan.at(-1)?.rows ?? [])).toEqual(['Bread', 'Frozen peas']);
  });

  it('limits due soon to the configured days, including zero', () => {
    expect(limitDueSoon(volatile, RECORDED_ON, 5)?.dueSoon).toHaveLength(1);
    expect(limitDueSoon(volatile, RECORDED_ON, 0)?.dueSoon).toHaveLength(0);
    expect(limitDueSoon(volatile, '2026-12-14', 0)?.dueSoon).toHaveLength(1);
    const undated = {
      ...volatile,
      dueSoon: volatile.dueSoon.map((i) => ({ ...i, nextDueDate: null })),
    };
    expect(limitDueSoon(undated, RECORDED_ON, 5)?.dueSoon).toHaveLength(0);
    expect(limitDueSoon(null, RECORDED_ON, 5)).toBeNull();
  });
});
