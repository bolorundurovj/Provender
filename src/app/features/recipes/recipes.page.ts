import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { RecipesStore } from '../../core/recipes/recipes.store';
import { StockStore } from '../../core/stock/stock.store';
import { formatAmount } from '../../core/stock/format';
import type { Fulfillment, Ingredient } from '../../api/grocy/recipes';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';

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
@Component({
  selector: 'pv-recipes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, ButtonComponent, IconComponent],
  providers: [RecipesStore],
  templateUrl: './recipes.page.html',
  styleUrl: './recipes.page.scss',
})
export class RecipesPage {
  protected readonly store = inject(RecipesStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly label = fulfillmentLabel;
  private readonly stock = inject(StockStore);
  protected readonly id = Number(inject(ActivatedRoute).snapshot.paramMap.get('recipeId')) || null;
  constructor() {
    void this.store.load(this.id);
    if (this.id && !this.stock.units().size) void this.stock.refresh();
  }
  protected amount(row: Ingredient, count: number | null): string {
    return count === null ? '' : formatAmount(count, this.stock.units().get(row.qu_id ?? 0));
  }
  protected state(row: Ingredient): string {
    return row.need_fulfilled
      ? 'In stock: ' + this.amount(row, row.stock_amount)
      : 'Missing ' +
          String(row.missing_amount ?? '') +
          (row.amount_on_shopping_list ? ' · on the shopping list' : '');
  }
}
