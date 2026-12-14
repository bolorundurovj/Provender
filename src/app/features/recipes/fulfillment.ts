import type { Fulfillment } from '../../api/grocy/recipes';
export function fulfillmentLabel(status: Fulfillment, detail = false): string {
  if (status.need_fulfilled) return 'Enough in stock';
  if (status.need_fulfilled_with_shopping_list)
    return detail
      ? 'Not enough in stock, but already on the shopping list'
      : 'Missing items are on the list';
  const count = status.missing_products_count;
  return detail
    ? 'Not enough in stock, ' +
        String(count) +
        (count === 1 ? ' ingredient' : ' ingredients') +
        ' missing'
    : String(count) + ' missing';
}
