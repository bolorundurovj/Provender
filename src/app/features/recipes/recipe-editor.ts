import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { type Recipe } from '../../api/grocy/recipes';
import { appendNotes } from '../../api/recipe-import/recipe-rich-text';
import { CONFIRMER } from '../../core/notifications/confirmer';
import { type RecipesStore } from '../../core/recipes/recipes.store';
import type { RecipeDraft } from '../../core/recipe-import/recipe-import.service';
import { UI_PLATFORM } from '../../platform/platform';
import { readPicture, type ProductPicture } from '../../platform/product-picture';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';
import { ProductPictureComponent } from '../../ui/product-picture/product-picture.component';
import {
  IngredientEditor,
  type IngredientEditorData,
  type IngredientValues,
} from './ingredient-editor';

export interface RecipeEditorData {
  readonly recipe: Recipe | null;
  readonly store: RecipesStore;
  readonly imported?: RecipeDraft | null;
}

export type RecipeEditorResult =
  { readonly kind: 'saved'; readonly id: number } | { readonly kind: 'deleted' };

interface Row extends IngredientValues {
  readonly key: number;
  readonly label: string;
}

@Component({
  selector: 'pv-recipe-editor',
  imports: [FormsModule, ButtonComponent, IconComponent, ProductPictureComponent],
  templateUrl: './recipe-editor.html',
  styleUrl: './recipe-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipeEditor {
  protected readonly data = inject<RecipeEditorData>(OVERLAY_DATA);
  protected readonly handle = inject<OverlayHandle<RecipeEditorResult>>(OVERLAY_HANDLE);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly confirm = inject(CONFIRMER);
  private readonly overlays = inject(OverlayService);
  private readonly store = this.data.store;

  protected readonly title = this.data.recipe ? 'Edit recipe' : 'New recipe';
  protected readonly action = this.data.recipe ? 'Save' : 'Create';
  protected readonly name = signal(this.data.recipe?.name ?? this.data.imported?.name ?? '');
  protected readonly servings = signal(
    this.data.recipe?.base_servings ?? this.data.imported?.baseServings ?? 1,
  );
  protected readonly description = signal(
    this.data.recipe?.description ?? this.data.imported?.description ?? '',
  );
  private readonly picture = signal<ProductPicture | null>(this.data.imported?.cover ?? null);
  protected readonly preview = signal(this.data.imported?.coverUrl ?? null);
  protected readonly existing = signal(this.data.recipe?.picture_file_name ?? null);
  protected readonly hasCover = computed(() => Boolean(this.preview() ?? this.existing()));
  protected readonly rows = signal<readonly Row[]>(
    (this.data.imported?.matches ?? []).flatMap((match, key) =>
      match.action === 'match' && match.productId !== null && match.amount !== null
        ? [
            {
              key,
              label: this.describe(match.amount, match.unitName, match.productName, match.note),
              product_id: match.productId,
              amount: match.amount,
              qu_id: match.unitId,
              note: match.note,
            },
          ]
        : [],
    ),
  );
  protected readonly notes = signal<readonly string[]>(
    (this.data.imported?.matches ?? []).flatMap((match) =>
      match.action === 'note' ? [match.line.original] : [],
    ),
  );
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  private savedId: number | null = null;
  private readonly savedRows = new Set<number>();
  private nextKey = this.rows().length + 1000;

  protected readonly valid = computed(() => {
    const count = this.servings();
    return this.name().trim() !== '' && Number.isInteger(count) && count >= 1;
  });

  protected async selectCover(field: HTMLInputElement): Promise<void> {
    const file = field.files?.[0];
    if (!file) return;
    field.value = '';
    const image = await readPicture(file);
    if (!image) {
      this.error.set('Choose a JPEG, PNG or WebP picture up to 20 MB.');
      return;
    }
    this.error.set(null);
    this.picture.set(image);
    this.preview.set('data:' + image.mime + ';base64,' + image.base64);
    this.existing.set(null);
  }

  protected removeCover(): void {
    this.picture.set(null);
    this.preview.set(null);
    this.existing.set(null);
  }

  protected editRow(row: Row | null): void {
    void this.store.loadEditorCatalog();
    this.overlays.open<boolean, IngredientEditorData>(IngredientEditor, {
      label: row ? 'Edit ingredient' : 'Add ingredient',
      kind: this.android ? 'sheet' : 'drawer',
      data: {
        recipeId: 0,
        store: this.store,
        item: row && {
          recipe_pos_id: row.key,
          product_id: row.product_id,
          recipe_amount: row.amount,
          qu_id: row.qu_id,
          note: row.note,
        },
        draft: {
          save: (values) => {
            const next = { ...values, key: row?.key ?? this.nextKey++, label: this.label(values) };
            this.rows.update((rows) =>
              row ? rows.map((r) => (r.key === row.key ? next : r)) : [...rows, next],
            );
          },
          remove: () => {
            if (row) this.removeRow(row.key);
          },
        },
      },
    });
  }

  protected removeRow(key: number): void {
    this.rows.update((rows) => rows.filter((r) => r.key !== key));
  }

  protected removeNote(index: number): void {
    this.notes.update((notes) => notes.filter((_, i) => i !== index));
  }

  private label(values: IngredientValues): string {
    return this.describe(
      values.amount,
      this.store.ingredientUnits().find((u) => u.id === values.qu_id)?.name ?? null,
      this.store.ingredientProducts().find((p) => p.id === values.product_id)?.name ?? null,
      values.note,
    );
  }

  private describe(
    amount: number,
    unit: string | null,
    product: string | null,
    note: string | null,
  ): string {
    return [String(amount), unit, product].filter(Boolean).join(' ') + (note ? ', ' + note : '');
  }

  protected async submit(): Promise<void> {
    if (!this.valid() || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.error.set(await this.save());
    } finally {
      this.busy.set(false);
    }
    if (this.error() === null && this.savedId !== null)
      this.handle.close({ kind: 'saved', id: this.savedId });
  }

  private async save(): Promise<string | null> {
    const picture = this.picture();
    if (picture) {
      const failed = await this.store.uploadCover(picture);
      if (failed) return failed;
    }
    const description = appendNotes(this.description().trim(), this.notes());
    const outcome = await this.store.saveRecipe(this.data.recipe?.id ?? this.savedId, {
      name: this.name().trim(),
      base_servings: Math.max(1, Math.round(this.servings())),
      description: description || null,
      picture_file_name: picture?.filename ?? this.existing(),
    });
    if (typeof outcome === 'string') return outcome;
    this.savedId = outcome.id;
    if (this.data.recipe) return null;
    for (const row of this.rows()) {
      if (this.savedRows.has(row.key)) continue;
      const message = await this.store.saveIngredient(null, {
        recipe_id: outcome.id,
        product_id: row.product_id,
        amount: row.amount,
        qu_id: row.qu_id,
        note: row.note,
      });
      if (message) return message;
      this.savedRows.add(row.key);
    }
    return null;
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
      message = await this.store.deleteRecipe(recipe);
    } finally {
      this.busy.set(false);
    }
    this.error.set(message);
    if (message === null) this.handle.close({ kind: 'deleted' });
  }
}
