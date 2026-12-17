import { Injectable, inject, signal } from '@angular/core';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import type { RememberedMapping } from './ingredient-match';

export const RECIPE_MAPPINGS_KEY = 'provender.recipeImportMappings';

@Injectable({ providedIn: 'root' })
export class RecipeMappingsStore {
  private readonly preferences = inject(PREFERENCE_STORE);
  private readonly state = signal<readonly RememberedMapping[]>(this.read());

  readonly mappings = this.state.asReadonly();

  remember(mapping: RememberedMapping): void {
    this.state.update((rows) => {
      const next = rows.filter((row) => row.lineKey !== mapping.lineKey);
      next.push(mapping);
      this.preferences.set(RECIPE_MAPPINGS_KEY, JSON.stringify(next));
      return next;
    });
  }

  forget(lineKey: string): void {
    this.state.update((rows) => {
      const next = rows.filter((row) => row.lineKey !== lineKey);
      this.preferences.set(RECIPE_MAPPINGS_KEY, JSON.stringify(next));
      return next;
    });
  }

  private read(): readonly RememberedMapping[] {
    try {
      const raw = this.preferences.get(RECIPE_MAPPINGS_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (row): row is RememberedMapping =>
          typeof row === 'object' &&
          row !== null &&
          typeof (row as RememberedMapping).lineKey === 'string' &&
          typeof (row as RememberedMapping).productId === 'number',
      );
    } catch {
      return [];
    }
  }
}
