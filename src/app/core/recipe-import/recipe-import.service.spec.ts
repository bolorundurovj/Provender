import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Api } from '../../api/core/api.service';
import { RecipeImportService, type RecipeDraft } from './recipe-import.service';
import { RecipeMappingsStore } from './recipe-mappings.store';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import type { IngredientMatch } from './ingredient-match';

function match(partial: Partial<IngredientMatch>): IngredientMatch {
  return {
    line: {
      original: '1 egg',
      quantity: { kind: 'exact', amount: 1 },
      unit: null,
      name: 'egg',
      note: null,
    },
    action: 'match',
    productId: 4,
    productName: 'Eggs',
    unitId: 12,
    unitName: 'piece',
    amount: 1,
    note: null,
    status: 'unit-confirmed',
    issue: null,
    suggestions: [],
    ...partial,
  };
}

function draft(matches: IngredientMatch[]): RecipeDraft {
  return {
    sourceUrl: 'https://blog.example/eggs',
    source: 'blog.example/eggs',
    name: 'Baked eggs',
    baseServings: 2,
    description: '<p>Method</p>',
    stepCount: 1,
    matches,
    cover: null,
    coverUrl: null,
  };
}

describe('RecipeImportService', () => {
  it('runs create recipe, positions and cover as resumable steps', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, value: 9 })
      .mockResolvedValueOnce({ ok: true, value: 21 })
      .mockResolvedValueOnce({ ok: true, value: 22 });
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { request } },
        { provide: PREFERENCE_STORE, useValue: { get: () => null, set: vi.fn() } },
        {
          provide: RecipeMappingsStore,
          useValue: { mappings: () => [], remember: vi.fn(), forget: vi.fn() },
        },
      ],
    });
    const service = TestBed.inject(RecipeImportService);
    const workflow = service.saveWorkflow(draft([match({}), match({})]));
    const outcome = await workflow.run();
    expect(outcome.status).toBe('done');
    expect(request).toHaveBeenCalledTimes(3);
    expect(workflow.result.recipeId).toBe(9);
    expect(workflow.result.savedPositions).toEqual([21, 22]);
  });

  it('reconciles a lost create-recipe response instead of duplicating', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: { kind: 'Timeout', message: 'timeout' } })
      .mockResolvedValueOnce({
        ok: true,
        value: [
          {
            id: 9,
            name: 'Baked eggs',
            description: null,
            type: 'normal',
            desired_servings: 2,
            base_servings: 2,
          },
        ],
      });
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { request } },
        { provide: PREFERENCE_STORE, useValue: { get: () => null, set: vi.fn() } },
        {
          provide: RecipeMappingsStore,
          useValue: { mappings: () => [], remember: vi.fn(), forget: vi.fn() },
        },
      ],
    });
    const service = TestBed.inject(RecipeImportService);
    const workflow = service.saveWorkflow(
      draft([match({ action: 'note', productId: null, amount: null })]),
    );
    const first = await workflow.run();
    expect(first.status).toBe('failed');
    const second = await workflow.run();
    expect(second.status).toBe('done');
    expect(workflow.result.recipeId).toBe(9);
  });

  it('counts stock, notes, skipped and attention rows', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { request: vi.fn() } },
        { provide: PREFERENCE_STORE, useValue: { get: () => null, set: vi.fn() } },
        {
          provide: RecipeMappingsStore,
          useValue: { mappings: () => [], remember: vi.fn(), forget: vi.fn() },
        },
      ],
    });
    const service = TestBed.inject(RecipeImportService);
    const counts = service.countForStock(
      draft([
        match({}),
        match({ action: 'note', productId: null, amount: null }),
        match({ action: 'skip', productId: null, amount: null }),
        match({ issue: 'no-product', productId: null }),
      ]),
    );
    expect(counts).toEqual({ stock: 1, notes: 1, skipped: 1, attention: 1 });
  });
});

describe('RecipeMappingsStore', () => {
  it('remembers and forgets mappings', () => {
    const values = new Map<string, string>();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PREFERENCE_STORE,
          useValue: {
            get: (key: string) => values.get(key) ?? null,
            set: (key: string, value: string) => values.set(key, value),
          },
        },
      ],
    });
    const store = TestBed.inject(RecipeMappingsStore);
    store.remember({ lineKey: 'olive oil', productId: 1, unitId: 3 });
    expect(store.mappings()).toEqual([{ lineKey: 'olive oil', productId: 1, unitId: 3 }]);
    store.forget('olive oil');
    expect(store.mappings()).toEqual([]);
  });
});
