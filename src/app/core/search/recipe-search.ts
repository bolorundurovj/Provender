import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { listObjects } from '../../api/grocy/objects';
import { allFulfillment, recipes } from '../../api/grocy/recipes';
import { RESULT_LIMIT } from './product-search';

export interface RecipeResult {
  readonly recipeId: number;
  readonly name: string;
  readonly enough: boolean;
}

interface Known {
  readonly id: number;
  readonly name: string;
}

// Finds recipes by name for the search palette, with whether the stock covers them.
@Injectable({ providedIn: 'root' })
export class RecipeSearch {
  private readonly api = inject(Api);
  private readonly catalog = signal<readonly Known[]>([]);
  private readonly enough = signal<ReadonlySet<number>>(new Set());

  async load(): Promise<void> {
    const [list, checks] = await Promise.all([
      this.api.request(listObjects(recipes)),
      this.api.request(allFulfillment()),
    ]);
    if (list.ok) {
      this.catalog.set(
        list.value.filter((r) => r.type === 'normal').map((r) => ({ id: r.id, name: r.name })),
      );
    }
    if (checks.ok) {
      this.enough.set(
        new Set(checks.value.filter((c) => c.need_fulfilled).map((c) => c.recipe_id)),
      );
    }
  }

  // Names starting with the query come first; reads signals, so it can back a computed.
  results(query: string): readonly RecipeResult[] {
    const text = query.trim().toLocaleLowerCase();
    if (text === '') return [];
    const rank = (name: string): number => (name.toLocaleLowerCase().startsWith(text) ? 0 : 1);
    const enough = this.enough();
    return this.catalog()
      .filter((recipe) => recipe.name.toLocaleLowerCase().includes(text))
      .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
      .slice(0, RESULT_LIMIT)
      .map((recipe) => ({ recipeId: recipe.id, name: recipe.name, enough: enough.has(recipe.id) }));
  }
}
