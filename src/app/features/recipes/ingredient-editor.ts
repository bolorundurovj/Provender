import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { type Ingredient } from '../../api/grocy/recipes';
import { type RecipesStore } from '../../core/recipes/recipes.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';

export interface IngredientEditorData {
  readonly recipeId: number;
  readonly item: Ingredient | null;
  readonly store: RecipesStore;
}

@Component({
  selector: 'pv-ingredient-editor',
  imports: [FormsModule, ButtonComponent, IconComponent],
  templateUrl: './ingredient-editor.html',
  styleUrl: './recipe-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IngredientEditor {
  protected readonly data = inject<IngredientEditorData>(OVERLAY_DATA);
  protected readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);
  protected readonly android = inject(UI_PLATFORM) === 'android';

  protected readonly title = this.data.item ? 'Edit ingredient' : 'Add ingredient';
  protected readonly productId = signal<number | null>(this.data.item?.product_id ?? null);
  protected readonly amount = signal(this.data.item?.recipe_amount ?? 1);
  protected readonly quId = signal<number | null>(this.data.item?.qu_id ?? null);
  protected readonly note = signal(this.data.item?.note ?? '');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly valid = computed(() => {
    const product = this.productId();
    const qty = this.amount();
    return product !== null && product > 0 && Number.isFinite(qty) && qty > 0;
  });

  constructor() {
    void this.data.store.loadEditorCatalog();
  }

  protected onProductChange(productId: number | null): void {
    this.productId.set(productId);
    if (productId !== null && this.quId() === null) {
      const match = this.data.store.ingredientProducts().find((p) => p.id === productId);
      if (match) this.quId.set(match.quantityUnitStockId);
    }
  }

  protected async submit(): Promise<void> {
    const product = this.productId();
    if (!this.valid() || product === null || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    let message: string | null;
    try {
      message = await this.data.store.saveIngredient(this.data.item?.recipe_pos_id ?? null, {
        recipe_id: this.data.recipeId,
        product_id: product,
        amount: this.amount(),
        qu_id: this.quId(),
        note: this.note().trim() || null,
      });
    } finally {
      this.busy.set(false);
    }
    this.error.set(message);
    if (message === null) this.handle.close(true);
  }

  protected async remove(): Promise<void> {
    const item = this.data.item;
    if (!item || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    let message: string | null;
    try {
      message = await this.data.store.deleteIngredient(item.recipe_pos_id);
    } finally {
      this.busy.set(false);
    }
    this.error.set(message);
    if (message === null) this.handle.close(true);
  }
}
