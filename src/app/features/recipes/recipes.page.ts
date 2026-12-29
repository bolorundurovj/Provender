import { PageActions } from '../../core/navigation/page-actions.service';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { IngredientEditor, type IngredientEditorData } from './ingredient-editor';
import { MealDialog } from './meal-dialog';
import { RecipeEditor, type RecipeEditorData, type RecipeEditorResult } from './recipe-editor';
import { RecipeImportDialog, type RecipeImportResult } from './recipe-import-dialog';
import type { RecipeDraft } from '../../core/recipe-import/recipe-import.service';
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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RecipesStore } from '../../core/recipes/recipes.store';
import { StockStore } from '../../core/stock/stock.store';
import { formatAmount } from '../../core/stock/format';
import type { Ingredient, Recipe } from '../../api/grocy/recipes';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { ProductPictureComponent } from '../../ui/product-picture/product-picture.component';

@Component({
  selector: 'pv-recipes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, ButtonComponent, IconComponent, ProductPictureComponent],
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
  private readonly router = inject(Router);

  protected async openRecipeEditor(
    recipe: Recipe | null = null,
    imported: RecipeDraft | null = null,
  ): Promise<void> {
    const handle = this.injector
      .get(OverlayService)
      .open<RecipeEditorResult, RecipeEditorData>(RecipeEditor, {
        label: recipe ? 'Edit recipe' : 'New recipe',
        kind: this.android ? 'sheet' : 'drawer',
        data: { recipe, store: this.store, imported },
      });
    const result = await handle.closed;
    if (result?.kind === 'deleted') {
      await this.router.navigateByUrl('/recipes');
    } else if (result?.kind === 'saved' && !recipe) {
      await this.router.navigate(['/recipes', result.id]);
    }
  }

  protected async openImport(): Promise<void> {
    const handle = this.injector
      .get(OverlayService)
      .open<RecipeImportResult, Record<string, never>>(RecipeImportDialog, {
        label: 'Import recipe from URL',
        kind: this.android ? 'sheet' : 'drawer',
        data: {},
      });
    const result = await handle.closed;
    if (result?.kind === 'draft') {
      await this.openRecipeEditor(null, result.draft);
    } else if (result?.kind === 'manual') {
      await this.openRecipeEditor();
    }
  }

  protected openIngredientEditor(recipeId: number, item: Ingredient | null = null): void {
    this.injector.get(OverlayService).open<boolean, IngredientEditorData>(IngredientEditor, {
      label: item ? 'Edit ingredient' : 'Add ingredient',
      kind: this.android ? 'sheet' : 'drawer',
      data: { recipeId, item, store: this.store },
    });
  }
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
    if (this.id) void this.store.loadProductPictures();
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
