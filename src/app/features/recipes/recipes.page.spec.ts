import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { StockStore } from '../../core/stock/stock.store';
import { RecipesStore } from '../../core/recipes/recipes.store';
import { UI_PLATFORM } from '../../platform/platform';
import { RecipesPage, fulfillmentLabel } from './recipes.page';
import { ingredients, fulfillment, recipes } from '../../api/grocy/recipes';
import * as v from 'valibot';
import catalog from '../../../../test/fixtures/grocy/4.7.1/objects-recipes.json';
import scaled from '../../../../test/fixtures/grocy/4.7.1/recipe-ingredients-2.json';
import check from '../../../../test/fixtures/grocy/4.7.1/recipe-fulfillment-2.json';

describe('Recipes page', () => {
  for (const platform of ['web', 'android']) {
    it('renders scaled ingredients and allows only valid actions on ' + platform, () => {
      const status = v.parse(fulfillment(1).schema, check.response.body);
      const rows = v.parse(v.array(ingredients.schema), scaled.response.body);
      const recipe = v.parse(
        recipes.schema,
        catalog.response.body.find((r) => r.id === 1),
      );
      const scale = vi.fn();
      const missing = vi.fn();
      const store = {
        load: vi.fn(),
        error: () => false,
        busy: () => false,
        recipe: () => recipe,
        statuses: () => new Map([[1, status]]),
        items: () => rows,
        scale,
        missing,
      };
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          {
            provide: ActivatedRoute,
            useValue: { snapshot: { paramMap: convertToParamMap({ recipeId: 1 }) } },
          },
          { provide: UI_PLATFORM, useValue: platform },
          { provide: StockStore, useValue: { units: () => new Map(), refresh: vi.fn() } },
        ],
      });
      TestBed.overrideComponent(RecipesPage, {
        set: { providers: [{ provide: RecipesStore, useValue: store }] },
      });
      const fixture = TestBed.createComponent(RecipesPage);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.textContent).toContain('Missing 1');
      expect(root.textContent).toContain('In stock: 3');
      expect(fulfillmentLabel(status)).toBe('1 missing');
      root.querySelector<HTMLButtonElement>('[aria-label="More servings"]')?.click();
      expect(scale).toHaveBeenCalledWith(2);
      const actions = root.querySelectorAll<HTMLButtonElement>('.actions button');
      expect(actions[0]?.disabled).toBe(true);
      actions[1]?.click();
      expect(missing).toHaveBeenCalledWith(1);
    });
  }
});
