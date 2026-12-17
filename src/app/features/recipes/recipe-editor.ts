import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { type Recipe } from '../../api/grocy/recipes';
import { CONFIRMER } from '../../core/notifications/confirmer';
import { type RecipesStore } from '../../core/recipes/recipes.store';
import type { RecipeDraft } from '../../core/recipe-import/recipe-import.service';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';

export interface RecipeEditorData {
  readonly recipe: Recipe | null;
  readonly store: RecipesStore;
  readonly imported?: RecipeDraft | null;
}

export type RecipeEditorResult =
  { readonly kind: 'saved'; readonly id: number } | { readonly kind: 'deleted' };

@Component({
  selector: 'pv-recipe-editor',
  imports: [FormsModule, ButtonComponent, IconComponent],
  templateUrl: './recipe-editor.html',
  styleUrl: './recipe-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipeEditor {
  protected readonly data = inject<RecipeEditorData>(OVERLAY_DATA);
  protected readonly handle = inject<OverlayHandle<RecipeEditorResult>>(OVERLAY_HANDLE);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly confirm = inject(CONFIRMER);

  protected readonly title = this.data.recipe ? 'Edit recipe' : 'New recipe';
  protected readonly name = signal(this.data.recipe?.name ?? this.data.imported?.name ?? '');
  protected readonly servings = signal(
    this.data.recipe?.base_servings ?? this.data.imported?.baseServings ?? 1,
  );
  protected readonly description = signal(
    this.data.recipe?.description ?? this.data.imported?.description ?? '',
  );
  protected readonly cover = signal(this.data.imported?.cover ?? null);
  protected readonly coverUrl = signal(this.data.imported?.coverUrl ?? null);
  protected readonly importedMatches = this.data.imported?.matches ?? [];
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly valid = computed(() => {
    const count = this.servings();
    return this.name().trim() !== '' && Number.isInteger(count) && count >= 1;
  });

  protected async submit(): Promise<void> {
    if (!this.valid() || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    let outcome: { id: number } | string;
    try {
      outcome = await this.data.store.saveRecipe(this.data.recipe?.id ?? null, {
        name: this.name().trim(),
        base_servings: Math.max(1, Math.round(this.servings())),
        description: this.description().trim() || null,
        picture_file_name: this.cover()?.filename ?? null,
      });
    } finally {
      this.busy.set(false);
    }
    if (typeof outcome === 'string') {
      this.error.set(outcome);
      return;
    }
    const recipeId = outcome.id;
    if (this.data.imported) {
      this.busy.set(true);
      try {
        for (const match of this.importedMatches) {
          if (match.action !== 'match' || match.productId === null || match.amount === null)
            continue;
          const message = await this.data.store.saveIngredient(null, {
            recipe_id: recipeId,
            product_id: match.productId,
            amount: match.amount,
            qu_id: match.unitId,
            note: match.note,
          });
          if (message) {
            this.error.set(message);
            return;
          }
        }
      } finally {
        this.busy.set(false);
      }
    }
    this.handle.close({ kind: 'saved', id: recipeId });
  }

  protected async remove(): Promise<void> {
    const recipe = this.data.recipe;
    if (!recipe || this.busy()) return;
    const ok = await this.confirm.confirm({
      title: 'Delete ' + recipe.name + '?',
      body: 'This removes the recipe and its ingredients from Grocy. This cannot be undone.',
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    this.busy.set(true);
    this.error.set(null);
    let message: string | null;
    try {
      message = await this.data.store.deleteRecipe(recipe);
    } finally {
      this.busy.set(false);
    }
    this.error.set(message);
    if (message === null) this.handle.close({ kind: 'deleted' });
  }
}
