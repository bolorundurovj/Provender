import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { type Recipe } from '../../api/grocy/recipes';
import { CONFIRMER } from '../../core/notifications/confirmer';
import { type RecipesStore } from '../../core/recipes/recipes.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';

export interface RecipeEditorData {
  readonly recipe: Recipe | null;
  readonly store: RecipesStore;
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
  protected readonly name = signal(this.data.recipe?.name ?? '');
  protected readonly servings = signal(this.data.recipe?.base_servings ?? 1);
  protected readonly description = signal(this.data.recipe?.description ?? '');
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
      });
    } finally {
      this.busy.set(false);
    }
    if (typeof outcome === 'string') {
      this.error.set(outcome);
    } else {
      this.handle.close({ kind: 'saved', id: outcome.id });
    }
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
