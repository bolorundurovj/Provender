import { PageActions } from '../../core/navigation/page-actions.service';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { MealDialog } from './meal-dialog';
import { fulfillmentLabel } from './fulfillment';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  effect,
  viewChild,
  type TemplateRef,
  DestroyRef,
  Injector,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { RecipesStore } from '../../core/recipes/recipes.store';
import { StockStore } from '../../core/stock/stock.store';
import { formatAmount } from '../../core/stock/format';
import type { Ingredient } from '../../api/grocy/recipes';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';

@Component({
  selector: 'pv-recipes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, ButtonComponent, IconComponent],
  providers: [RecipesStore, MealPlanStore],
  templateUrl: './recipes.page.html',
  styleUrl: './recipes.page.scss',
})
export class RecipesPage {
  protected readonly store = inject(RecipesStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly label = fulfillmentLabel;
  private readonly stock = inject(StockStore);
  protected readonly id = Number(inject(ActivatedRoute).snapshot.paramMap.get('recipeId')) || null;

  private readonly header = viewChild.required<TemplateRef<unknown>>('webHeader');
  private readonly actions = viewChild.required<TemplateRef<unknown>>('actions');
  private readonly injector = inject(Injector);
  protected async plan(): Promise<void> {
    const store = this.injector.get(MealPlanStore);
    await store.start();
    if (store.error()) return;
    const day = store.today;
    const label =
      'Add to ' +
      new Date(day + 'T12:00').toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
    this.injector.get(OverlayService).open(MealDialog, {
      label,
      kind: this.android ? 'sheet' : 'dialog',
      dialogLayout: 'editor',
      data: { day, label, store },
    });
  }
  constructor() {
    if (this.id) {
      const actions = inject(PageActions);
      const destroyRef = inject(DestroyRef);
      effect(() => {
        if (this.android) actions.show(this.actions(), destroyRef);
        else actions.showHeader(this.header(), destroyRef);
      });
    }
    void this.store.load(this.id);
    if (this.id && !this.stock.units().size) void this.stock.refresh();
  }

  protected summary(description: string): string {
    return (
      description
        .split(/<(?:ol|ul)\b/i)[0]
        ?.replace(/<[^>]*>/g, ' ')
        .trim() ?? ''
    );
  }
  protected hasSteps(description: string): boolean {
    return /<(ol|ul)\b/i.test(description);
  }
  protected preparation(description: string): string {
    return description.slice(description.search(/<(ol|ul)\b/i));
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
