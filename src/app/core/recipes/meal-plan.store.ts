import { computed, inject, Injectable, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { products, type ProductRecord } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import type { Meal } from '../../api/grocy/recipes';
import { RecipesStore } from './recipes.store';

// Grocy names weekly totals with SQLite strftime('%Y-%W'), including week 00.
export function weekKey(day: string): string {
  const date = new Date(day + 'T00:00:00Z');
  const year = date.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const firstMonday = (8 - new Date(start).getUTCDay()) % 7;
  return (
    String(year) +
    '-' +
    String(1 + Math.floor(((date.getTime() - start) / 86400000 - firstMonday) / 7)).padStart(2, '0')
  );
}
@Injectable()
export class MealPlanStore extends RecipesStore {
  private readonly client = inject(Api);
  readonly products = signal<readonly ProductRecord[]>([]);
  readonly current = computed(() => this.entries().filter((e) => e.day === this.today && !e.done));
  readonly totals = computed(() => {
    const keys = new Set(
      this.week()
        .filter((e) => !e.done)
        .map((e) => weekKey(e.day)),
    );
    return this.catalog().filter(
      (r) =>
        r.type === 'mealplan-week' &&
        keys.has(r.name) &&
        this.statuses().get(r.id)?.need_fulfilled_with_shopping_list === false &&
        !this.statuses().get(r.id)?.need_fulfilled,
    );
  });
  async start(): Promise<void> {
    await this.load(null, true);
    const rows = await this.client.request(listObjects(products));
    if (rows.ok) this.products.set(rows.value.filter((p) => p.active));
  }
  onDay(day: string): Meal[] {
    const order = this.sections().map((s) => s.id);
    return this.week()
      .filter((e) => e.day === day)
      .sort((a, b) => order.indexOf(a.section_id ?? -1) - order.indexOf(b.section_id ?? -1));
  }
  name(e: Meal): string {
    return (
      this.list().find((r) => r.id === e.recipe_id)?.name ??
      this.products().find((p) => p.id === e.product_id)?.name ??
      e.note ??
      (e.product_id ? 'Product' : 'Recipe')
    );
  }
  section(e: Meal): string {
    return this.sections().find((s) => s.id === e.section_id)?.name ?? '';
  }
  shadow(e: Meal): number | undefined {
    return this.catalog().find(
      (r) => r.type === 'mealplan-shadow' && r.name === e.day + '#' + String(e.id),
    )?.id;
  }
  async add(
    day: string,
    sectionId: number,
    recipeId: number | null,
    productId: string | null = null,
    note = '',
    amount = 1,
  ): Promise<boolean> {
    const product = this.products().find((p) => p.id === Number(productId));
    const recipe = this.list().find((r) => r.id === recipeId);
    if (!recipe && !product && !note) return false;
    return this.changeMeal({
      day: day,
      type: recipe ? 'recipe' : product ? 'product' : 'note',
      recipe_id: recipeId,
      recipe_servings: recipe?.desired_servings ?? 1,
      product_id: product?.id ?? null,
      product_amount: product ? amount : 0,
      product_qu_id: product?.quantityUnitStockId ?? null,
      note: note || null,
      section_id: sectionId,
    });
  }
  async addWeek(): Promise<void> {
    for (const total of this.totals()) await this.missing(total.id);
  }
}
