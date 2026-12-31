import { describe, expect, it } from 'vitest';
import { type Fulfillment } from '../../api/grocy/recipes';
import { fulfillmentLabel } from './fulfillment';

const status = (
  need_fulfilled: boolean,
  need_fulfilled_with_shopping_list: boolean,
  missing_products_count: number,
): Fulfillment => ({
  recipe_id: 1,
  need_fulfilled,
  need_fulfilled_with_shopping_list,
  missing_products_count,
});

describe('fulfillmentLabel', () => {
  it('reports a fulfilled recipe', () => {
    expect(fulfillmentLabel(status(true, false, 0))).toBe('Enough in stock');
    expect(fulfillmentLabel(status(true, false, 0), true)).toBe('Enough in stock');
  });

  it('reports missing items that are already on the shopping list', () => {
    expect(fulfillmentLabel(status(false, true, 2))).toBe('Missing items are on the list');
    expect(fulfillmentLabel(status(false, true, 2), true)).toBe(
      'Not enough in stock, but already on the shopping list',
    );
  });

  it('counts missing ingredients in both the short and the detailed form', () => {
    expect(fulfillmentLabel(status(false, false, 1))).toBe('1 missing');
    expect(fulfillmentLabel(status(false, false, 3))).toBe('3 missing');
    expect(fulfillmentLabel(status(false, false, 1), true)).toBe(
      'Not enough in stock, 1 ingredient missing',
    );
    expect(fulfillmentLabel(status(false, false, 3), true)).toBe(
      'Not enough in stock, 3 ingredients missing',
    );
  });
});
