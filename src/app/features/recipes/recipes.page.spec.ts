import { PageActions } from '../../core/navigation/page-actions.service';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { MealDialog } from './meal-dialog';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { StockStore } from '../../core/stock/stock.store';
import { RecipesStore } from '../../core/recipes/recipes.store';
import { UI_PLATFORM } from '../../platform/platform';
import { fulfillmentLabel } from './fulfillment';
import { RecipesPage } from './recipes.page';
import { ingredients, fulfillment, recipes } from '../../api/grocy/recipes';
import * as v from 'valibot';
import catalog from '../../../../test/fixtures/grocy/4.7.1/objects-recipes.json';
import scaled from '../../../../test/fixtures/grocy/4.7.1/recipe-ingredients-2.json';
import check from '../../../../test/fixtures/grocy/4.7.1/recipe-fulfillment-2.json';

describe('Recipes page', () => {
  for (const platform of ['web', 'android']) {
    it('renders scaled ingredients and allows only valid actions on ' + platform, async () => {
      const status = v.parse(fulfillment(1).schema, check.response.body);
      const rows = v.parse(v.array(ingredients.schema), scaled.response.body);
      const recipe = v.parse(
        recipes.schema,
        catalog.response.body.find((r) => r.id === 1),
      );
      recipe.description = '<p>Peas on toast.</p><ol><li>Toast the bread.</li></ol>';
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
      const open = vi.fn();
      const mealStore = {
        today: '2026-12-14',
        start: vi.fn().mockResolvedValue(undefined),
        error: vi.fn().mockReturnValue(false),
      };
      TestBed.overrideComponent(RecipesPage, {
        set: {
          providers: [
            { provide: RecipesStore, useValue: store },
            { provide: MealPlanStore, useValue: mealStore },
            { provide: OverlayService, useValue: { open } },
          ],
        },
      });
      const fixture = TestBed.createComponent(RecipesPage);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('.intro')?.textContent).toBe('Peas on toast.');
      expect(root.querySelector('ol li')?.textContent).toBe('Toast the bread.');
      expect(root.textContent).toContain('Missing 1');
      expect(root.textContent).toContain('In stock: 3');
      expect(fulfillmentLabel(status)).toBe('1 missing');
      root.querySelector<HTMLButtonElement>('[aria-label="More servings"]')?.click();
      expect(scale).toHaveBeenCalledWith(2);
      const actions = root.querySelectorAll<HTMLButtonElement>('.actions button');
      expect(actions[0]?.disabled).toBe(true);
      actions[1]?.click();
      expect(missing).toHaveBeenCalledWith(1);
      const pageActions = TestBed.inject(PageActions);
      const template = platform === 'android' ? pageActions.template() : pageActions.header();
      if (!template) throw new Error('Missing recipe actions');
      const view = template.createEmbeddedView({});
      view.detectChanges();
      const container = document.createElement('div');
      container.append(...(view.rootNodes as Node[]));
      const plan = container.querySelector<HTMLButtonElement>('[aria-label="Add to meal plan"]');
      plan?.click();
      await fixture.whenStable();
      expect(open).toHaveBeenCalledWith(
        MealDialog,
        expect.objectContaining({
          kind: platform === 'android' ? 'sheet' : 'dialog',
          data: { day: mealStore.today, label: 'Add to Mon 14 Dec', store: mealStore },
        }),
      );
      mealStore.error.mockReturnValue(true);
      plan?.click();
      await fixture.whenStable();
      expect(open).toHaveBeenCalledTimes(1);
      view.destroy();
    });
  }
});
