import { signal } from '@angular/core';
import { PageActions } from '../../core/navigation/page-actions.service';
import { CONFIRMER } from '../../core/notifications/confirmer';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { OVERLAY_DATA, OVERLAY_HANDLE } from '../../ui/overlay/overlay-ref';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { IngredientEditor, type IngredientEditorData } from './ingredient-editor';
import { MealDialog } from './meal-dialog';
import { RecipeEditor, type RecipeEditorData } from './recipe-editor';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { StockStore } from '../../core/stock/stock.store';
import { RecipesStore } from '../../core/recipes/recipes.store';
import { UI_PLATFORM } from '../../platform/platform';
import { fulfillmentLabel } from './fulfillment';
import { RecipesPage } from './recipes.page';
import { ProductPictures } from '../../core/products/product-pictures';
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
      const pictureLoad = vi.fn().mockResolvedValue(null);
      const store = {
        load: vi.fn(),
        error: () => false,
        busy: () => false,
        recipe: () => recipe,
        statuses: () => new Map([[1, status]]),
        items: () => rows,
        productPictures: () => new Map([[2, 'bread.jpg']]),
        loadProductPictures: vi.fn(),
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
          { provide: ProductPictures, useValue: { load: pictureLoad } },
        ],
      });
      const open = vi
        .fn()
        .mockReturnValueOnce({ closed: Promise.resolve(undefined) })
        .mockReturnValueOnce({ closed: Promise.resolve({ kind: 'deleted' }) })
        .mockReturnValue({ closed: Promise.resolve(undefined) });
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
      expect(store.loadProductPictures).toHaveBeenCalled();
      await fixture.whenStable();
      expect(pictureLoad).toHaveBeenCalledWith('bread.jpg', 'product');
      expect(pictureLoad).toHaveBeenCalledTimes(1);
      expect(root.querySelectorAll('.row pv-product-picture')).toHaveLength(2);
      expect(root.querySelector('.art pv-product-picture.cover')).not.toBeNull();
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
      const editBtn = container.querySelector<HTMLButtonElement>('[aria-label="Edit recipe"]');
      const navigateByUrl = vi
        .spyOn(TestBed.inject(Router), 'navigateByUrl')
        .mockResolvedValue(true);
      editBtn?.click();
      await fixture.whenStable();
      expect(open).toHaveBeenCalledWith(
        RecipeEditor,
        expect.objectContaining({ label: 'Edit recipe' }),
      );
      expect(navigateByUrl).toHaveBeenCalledWith('/recipes');
      root.querySelector<HTMLButtonElement>('.card-head button')?.click();
      expect(open).toHaveBeenCalledWith(
        IngredientEditor,
        expect.objectContaining({ label: 'Add ingredient' }),
      );
      root.querySelector<HTMLButtonElement>('.row .edit-btn')?.click();
      expect(open).toHaveBeenCalledWith(
        IngredientEditor,
        expect.objectContaining({ label: 'Edit ingredient' }),
      );
      view.destroy();
    });
  }
});

describe('Recipe and ingredient editors', () => {
  it('saves, reports errors, cancels and deletes a recipe with confirmation', async () => {
    const close = vi.fn();
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const saveRecipe = vi
      .fn()
      .mockResolvedValueOnce('Duplicate recipe')
      .mockResolvedValueOnce({ id: 7 });
    const deleteRecipe = vi.fn().mockResolvedValue(null);
    const recipe = {
      id: 7,
      name: 'Peas on toast',
      description: 'Toast bread',
      type: 'normal',
      base_servings: 2,
      desired_servings: 2,
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: UI_PLATFORM, useValue: 'web' },
        { provide: OVERLAY_HANDLE, useValue: { close } },
        { provide: CONFIRMER, useValue: { confirm } },
        {
          provide: OVERLAY_DATA,
          useValue: {
            recipe,
            store: { saveRecipe, deleteRecipe } as unknown as RecipesStore,
          } satisfies RecipeEditorData,
        },
      ],
    });
    const fixture = TestBed.createComponent(RecipeEditor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Duplicate recipe');
    expect(close).not.toHaveBeenCalled();

    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(saveRecipe).toHaveBeenLastCalledWith(7, {
      name: 'Peas on toast',
      base_servings: 2,
      description: 'Toast bread',
      picture_file_name: null,
    });
    expect(close).toHaveBeenCalledWith({ kind: 'saved', id: 7 });

    el.querySelector<HTMLButtonElement>('button.danger')?.click();
    await fixture.whenStable();
    expect(deleteRecipe).not.toHaveBeenCalled();

    el.querySelector<HTMLButtonElement>('button.danger')?.click();
    await fixture.whenStable();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(deleteRecipe).toHaveBeenCalledWith(recipe);
    expect(close).toHaveBeenCalledWith({ kind: 'deleted' });
  });

  it('adds, defaults unit from product, reports errors, and removes a recipe ingredient', async () => {
    const close = vi.fn();
    const saveIngredient = vi
      .fn()
      .mockResolvedValueOnce('Server error')
      .mockResolvedValueOnce(null);
    const deleteIngredient = vi.fn().mockResolvedValue(null);
    const loadEditorCatalog = vi.fn().mockResolvedValue(undefined);
    const store = {
      ingredientProducts: signal([{ id: 3, name: 'Bread', quantityUnitStockId: 2 }]),
      ingredientUnits: signal([{ id: 2, name: 'Slice' }]),
      loadEditorCatalog,
      saveIngredient,
      deleteIngredient,
    } as unknown as RecipesStore;
    TestBed.configureTestingModule({
      providers: [
        { provide: UI_PLATFORM, useValue: 'web' },
        { provide: OVERLAY_HANDLE, useValue: { close } },
        {
          provide: OVERLAY_DATA,
          useValue: {
            recipeId: 1,
            item: {
              recipe_id: 1,
              recipe_pos_id: 9,
              product_id: null,
              product_name: 'Bread',
              qu_id: null,
              stock_amount: 1,
              amount_on_shopping_list: 0,
              recipe_amount: 2,
              recipe_variable_amount: null,
              missing_amount: 0,
              need_fulfilled: true,
              need_fulfilled_with_shopping_list: true,
              note: 'toasted',
              ingredient_group: null,
              product_group: null,
            },
            store,
          } satisfies IngredientEditorData,
        },
      ],
    });
    const fixture = TestBed.createComponent(IngredientEditor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const select = el.querySelector<HTMLSelectElement>('select[name=productId]');
    if (!select) throw new Error('Missing product select');
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Server error');

    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(saveIngredient).toHaveBeenLastCalledWith(9, {
      recipe_id: 1,
      product_id: 3,
      amount: 2,
      qu_id: 2,
      note: 'toasted',
    });
    expect(close).toHaveBeenCalledWith(true);

    el.querySelector<HTMLButtonElement>('button.danger')?.click();
    await fixture.whenStable();
    expect(deleteIngredient).toHaveBeenCalledWith(9);
  });

  it('creates a new recipe from the list and navigates to it', async () => {
    const open = vi.fn().mockReturnValue({ closed: Promise.resolve({ kind: 'saved', id: 42 }) });
    const store = {
      load: vi.fn(),
      error: () => false,
      busy: () => false,
      list: () => [],
      recipe: () => undefined,
      statuses: () => new Map(),
      items: () => [],
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}) } },
        },
        { provide: UI_PLATFORM, useValue: 'web' },
        { provide: StockStore, useValue: { units: () => new Map(), refresh: vi.fn() } },
      ],
    });
    TestBed.overrideComponent(RecipesPage, {
      set: {
        providers: [
          { provide: RecipesStore, useValue: store },
          { provide: MealPlanStore, useValue: {} },
          { provide: OverlayService, useValue: { open } },
        ],
      },
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(RecipesPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.toolbar button:last-child')?.click();
    await fixture.whenStable();
    expect(open).toHaveBeenCalledWith(
      RecipeEditor,
      expect.objectContaining({ label: 'New recipe' }),
    );
    expect(navigate).toHaveBeenCalledWith(['/recipes', 42]);
  });
});
