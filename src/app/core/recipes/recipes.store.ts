import { ShoppingCount } from '../shopping/shopping-count';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { createObject, deleteObject, listObjects, updateObject } from '../../api/grocy/objects';
import { uploadRecipePicture } from '../../api/grocy/pictures';
import type { ProductPicture } from '../../platform/product-picture';
import {
  products as productCatalog,
  quantityUnits,
  type ProductRecord,
  type QuantityUnitRecord,
} from '../../api/grocy/master-data';
import {
  allFulfillment,
  fulfillment,
  ingredients,
  meals,
  positions,
  recipes,
  sections,
  recipeAction,
  type Fulfillment,
  type IngredientInput,
  type Recipe,
  type RecipeInput,
  type Ingredient,
  type Meal,
  type NewMeal,
  type Section,
} from '../../api/grocy/recipes';
import { CLOCK, localIsoDate } from '../clock/clock';
import { NOTIFIER } from '../notifications/notifier';
import { StockStore } from '../stock/stock.store';
import { TransactionCoordinator } from '../transactions/transaction-coordinator';

export function weekDays(date: Date, offset: number): string[] {
  const monday = new Date(date);
  monday.setDate(date.getDate() - ((date.getDay() + 6) % 7) + 7 * offset);
  return Array.from({ length: 7 }, (_, i) =>
    localIsoDate(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)),
  );
}
// Grocy's recipe page orders by ingredient group, then product group (SQLite ASC, nulls first).
export function grocyOrder(rows: readonly Ingredient[]): Ingredient[] {
  const compare = (a: string | null, b: string | null): number => {
    const x = a ?? '',
      y = b ?? '';
    return x < y ? -1 : x > y ? 1 : 0;
  };
  return [...rows].sort(
    (a, b) =>
      compare(a.ingredient_group, b.ingredient_group) || compare(a.product_group, b.product_group),
  );
}
@Injectable()
export class RecipesStore {
  private readonly api = inject(Api);
  private readonly notify = inject(NOTIFIER);
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly shopping = inject(ShoppingCount);
  private readonly stock = inject(StockStore);
  private readonly clock = inject(CLOCK);
  readonly busy = signal(false);
  readonly error = signal(false);
  readonly catalog = signal<readonly Recipe[]>([]);
  readonly list = computed(() => this.catalog().filter((r) => r.type === 'normal'));
  readonly statuses = signal(new Map<number, Fulfillment>());
  readonly selected = signal<number | null>(null);
  readonly recipe = computed(() => this.list().find((r) => r.id === this.selected()));
  readonly items = signal<readonly Ingredient[]>([]);
  readonly entries = signal<readonly Meal[]>([]);
  readonly sections = signal<readonly Section[]>([]);
  readonly ingredientProducts = signal<readonly ProductRecord[]>([]);
  readonly ingredientUnits = signal<readonly QuantityUnitRecord[]>([]);
  readonly productPictures = signal<ReadonlyMap<number, string>>(new Map());
  readonly offset = signal(0);
  readonly days = computed(() => weekDays(this.clock(), this.offset()));
  readonly today = localIsoDate(this.clock());
  readonly week = computed(() => this.entries().filter((e) => this.days().includes(e.day)));
  private plan = false;
  private pictures: Promise<void> | null = null;
  async load(selected: number | null = null, plan = false): Promise<void> {
    if (this.busy()) return;
    this.plan = plan;
    this.selected.set(selected);
    await this.run(() => this.refresh());
  }
  private async refresh(): Promise<boolean> {
    const [data, checks] = await Promise.all([
      this.api.request(listObjects(recipes)),
      this.api.request(allFulfillment()),
    ]);
    if (!data.ok || !checks.ok) return false;
    this.catalog.set(data.value);
    this.statuses.set(new Map(checks.value.map((c) => [c.recipe_id, c])));
    if (this.plan) {
      const [all, groups] = await Promise.all([
        this.api.request(listObjects(meals)),
        this.api.request(listObjects(sections)),
      ]);
      if (!all.ok || !groups.ok) return false;
      this.entries.set(all.value);
      this.sections.set([...groups.value].sort((a, b) => a.sort_number - b.sort_number));
    }
    const id = this.selected();
    return id === null || (!!this.recipe() && (await this.detail(id)));
  }
  private async detail(id: number): Promise<boolean> {
    const [check, rows] = await Promise.all([
      this.api.request(fulfillment(id)),
      this.api.request(listObjects(ingredients, { where: { recipe_id: id } })),
    ]);
    if (!check.ok || !rows.ok) return false;
    this.items.set(grocyOrder(rows.value));
    this.statuses.update((previous) => new Map(previous).set(id, check.value));
    return true;
  }
  private async run(work: () => Promise<boolean>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      this.error.set(!(await work()));
    } finally {
      this.busy.set(false);
    }
  }
  async scale(count: number): Promise<void> {
    const current = this.recipe();
    if (!current || count < 1 || !Number.isInteger(count)) return;
    await this.run(async () => {
      const saved = await this.api.request(
        updateObject(recipes, current.id, { desired_servings: count }),
      );
      if (!saved.ok) return false;
      this.catalog.update((all) =>
        all.map((r) => (r.id === current.id ? { ...r, desired_servings: count } : r)),
      );
      return this.detail(current.id);
    });
  }
  async changeMeal(input: NewMeal | number): Promise<boolean> {
    let confirmed = false;
    await this.run(async () => {
      const saved =
        typeof input === 'number'
          ? await this.api.request(deleteObject(meals, input))
          : await this.api.request(createObject(meals, input));
      confirmed = saved.ok;
      if (!saved.ok)
        this.notify.show({
          message: 'Could not confirm the meal plan change. Check the plan before retrying.',
        });
      return this.refresh();
    });
    return confirmed;
  }
  async missing(id: number): Promise<void> {
    await this.run(async () => {
      const saved = await this.api.request(
        recipeAction(id, 'add-not-fulfilled-products-to-shoppinglist'),
      );
      if (saved.ok) this.shopping.changed.update((value) => value + 1);
      this.notify.show({
        message: saved.ok
          ? 'Missing products added to shopping list'
          : 'Could not confirm the shopping list change.',
      });
      return this.refresh();
    });
  }
  async cook(id: number): Promise<void> {
    if (!this.statuses().get(id)?.need_fulfilled) return;
    const recipeName = this.catalog().find((r) => r.id === id)?.name ?? '';
    await this.run(async () => {
      const result = await this.coordinator.cook(id);
      void this.stock.refresh();
      const message = result.saved
        ? `Consumed the ingredients of ${recipeName}`
        : 'Could not confirm consumption. Check the stock journal.';
      const transaction = result.transaction;
      const product = result.product;
      const refreshed = await this.refresh();
      this.notify.show(
        transaction && product
          ? {
              message,
              undo: () => {
                void this.undo(transaction, product);
              },
            }
          : { message },
      );
      return refreshed;
    });
  }
  private async undo(transaction: string, product: number): Promise<void> {
    const saved = await this.coordinator.undoTransaction(transaction, product);
    this.notify.show({ message: saved.ok ? 'Consumption undone' : 'Could not undo consumption.' });
    void this.stock.refresh();
    await this.run(() => this.refresh());
  }
  loadProductPictures(): Promise<void> {
    this.pictures ??= this.api.request(listObjects(productCatalog)).then((res) => {
      if (!res.ok) {
        this.pictures = null;
        return;
      }
      this.productPictures.set(
        new Map(
          res.value.flatMap((p) => (p.pictureFileName ? [[p.id, p.pictureFileName] as const] : [])),
        ),
      );
    });
    return this.pictures;
  }
  async loadEditorCatalog(): Promise<void> {
    const [prod, unit] = await Promise.all([
      this.api.request(listObjects(productCatalog)),
      this.api.request(listObjects(quantityUnits)),
    ]);
    if (prod.ok) {
      this.ingredientProducts.set([...prod.value].sort((a, b) => a.name.localeCompare(b.name)));
    }
    if (unit.ok) {
      this.ingredientUnits.set([...unit.value].sort((a, b) => a.name.localeCompare(b.name)));
    }
  }
  async uploadCover(picture: ProductPicture): Promise<string | null> {
    const res = await this.api.request(uploadRecipePicture(picture));
    return res.ok ? null : 'Could not upload the cover image.';
  }
  async saveRecipe(id: number | null, input: RecipeInput): Promise<{ id: number } | string> {
    if (id === null) {
      const res = await this.api.request(
        createObject(recipes, { ...input, desired_servings: input.base_servings, type: 'normal' }),
      );
      if (!res.ok) {
        return 'message' in res.error && res.error.message
          ? res.error.message
          : 'Could not save recipe.';
      }
      await this.refresh();
      this.notify.show({ message: input.name + ' added' });
      return { id: res.value };
    }
    const res = await this.api.request(updateObject(recipes, id, input));
    if (!res.ok) {
      return 'message' in res.error && res.error.message
        ? res.error.message
        : 'Could not save recipe.';
    }
    await this.refresh();
    this.notify.show({ message: input.name + ' saved' });
    return { id };
  }
  async deleteRecipe(recipe: Recipe): Promise<string | null> {
    const res = await this.api.request(deleteObject(recipes, recipe.id));
    if (!res.ok) {
      return 'message' in res.error && res.error.message
        ? res.error.message
        : 'Could not delete ' + recipe.name + '.';
    }
    this.selected.set(null);
    await this.refresh();
    this.notify.show({ message: recipe.name + ' deleted' });
    return null;
  }
  async saveIngredient(posId: number | null, input: IngredientInput): Promise<string | null> {
    const res = await (posId === null
      ? this.api.request(createObject(positions, input))
      : this.api.request(updateObject(positions, posId, input)));
    if (!res.ok) {
      return 'message' in res.error && res.error.message
        ? res.error.message
        : 'Could not save ingredient.';
    }
    await this.refresh();
    this.notify.show({ message: posId === null ? 'Ingredient added' : 'Ingredient saved' });
    return null;
  }
  async deleteIngredient(posId: number): Promise<string | null> {
    const res = await this.api.request(deleteObject(positions, posId));
    if (!res.ok) {
      return 'message' in res.error && res.error.message
        ? res.error.message
        : 'Could not remove ingredient.';
    }
    await this.refresh();
    this.notify.show({ message: 'Ingredient removed' });
    return null;
  }
}
