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

function draft(matches: IngredientMatch[], cover: RecipeDraft['cover']): RecipeDraft {
  return {
    sourceUrl: 'https://blog.example/eggs',
    source: 'blog.example/eggs',
    name: 'Baked eggs',
    baseServings: null,
    description: '<p>Method</p>',
    stepCount: 1,
    matches,
    cover,
    coverUrl: cover ? 'https://blog.example/eggs.jpg' : null,
  };
}

describe('RecipeImportService save with cover', () => {
  it('uploads the cover and attaches it after the recipe', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, value: 9 })
      .mockResolvedValueOnce({ ok: true, value: null })
      .mockResolvedValueOnce({ ok: true, value: null });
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
      draft([match({ action: 'note', productId: null, amount: null })], {
        filename: 'cover.jpg',
        mime: 'image/jpeg',
        base64: 'AA==',
      }),
    );
    const outcome = await workflow.run();
    expect(outcome.status).toBe('done');
    expect(request).toHaveBeenCalledTimes(3);
    expect(workflow.result.coverFileName).toBe('cover.jpg');
  });

  it('uses one serving when the yield is missing and saves the recipe', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, value: 3 })
      .mockResolvedValueOnce({ ok: true, value: 30 })
      .mockResolvedValueOnce({ ok: true, value: null })
      .mockResolvedValueOnce({ ok: true, value: null });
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
      draft([match({})], { filename: 'x.jpg', mime: 'image/jpeg', base64: 'AA==' }),
    );
    const outcome = await workflow.run();
    expect(outcome.status).toBe('done');
    expect(request).toHaveBeenCalledTimes(4);
    expect(workflow.result.recipeId).toBe(3);
    expect(workflow.result.coverFileName).toBe('x.jpg');
  });
});
