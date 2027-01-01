import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CONFIRMER } from '../../core/notifications/confirmer';
import { OVERLAY_DATA, OVERLAY_HANDLE } from '../../ui/overlay/overlay-ref';
import { UI_PLATFORM } from '../../platform/platform';
import { RecipeEditor } from './recipe-editor';
import type { RecipesStore } from '../../core/recipes/recipes.store';
import type { RecipeDraft } from '../../core/recipe-import/recipe-import.service';
import type { IngredientMatch } from '../../core/recipe-import/ingredient-match';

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

function importedDraft(): RecipeDraft {
  return {
    sourceUrl: 'https://blog.example/eggs',
    source: 'blog.example/eggs',
    name: 'Baked eggs',
    baseServings: 2,
    description: '<p>Method</p>',
    stepCount: 1,
    matches: [
      match({}),
      match({
        action: 'note',
        productId: null,
        amount: null,
        note: 'to taste',
        line: {
          original: 'salt to taste',
          quantity: { kind: 'none' },
          unit: null,
          name: 'salt to taste',
          note: 'to taste',
        },
      }),
      match({
        action: 'skip',
        productId: null,
        amount: null,
        line: {
          original: '2 onions',
          quantity: { kind: 'exact', amount: 2 },
          unit: null,
          name: 'onions',
          note: null,
        },
      }),
    ],
    cover: { filename: 'cover.jpg', mime: 'image/jpeg', base64: 'AA==' },
    coverUrl: 'https://blog.example/eggs.jpg',
  };
}

describe('RecipeEditor with an imported draft', () => {
  it('prefills the form and saves the cover and usable ingredients', async () => {
    const close = vi.fn();
    const saveRecipe = vi.fn().mockResolvedValue({ id: 11 });
    const saveIngredient = vi.fn().mockResolvedValue(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: UI_PLATFORM, useValue: 'web' },
        { provide: OVERLAY_HANDLE, useValue: { close } },
        { provide: CONFIRMER, useValue: { confirm: vi.fn() } },
        {
          provide: OVERLAY_DATA,
          useValue: {
            recipe: null,
            imported: importedDraft(),
            store: { saveRecipe, saveIngredient, deleteRecipe: vi.fn() } as unknown as RecipesStore,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(RecipeEditor);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('img')?.getAttribute('src')).toBe('https://blog.example/eggs.jpg');
    expect(el.textContent).toContain('Eggs');

    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(saveRecipe).toHaveBeenCalledWith(null, {
      name: 'Baked eggs',
      base_servings: 2,
      description: '<p>Method</p>',
      picture_file_name: 'cover.jpg',
    });
    expect(saveIngredient).toHaveBeenCalledTimes(1);
    expect(saveIngredient).toHaveBeenCalledWith(null, {
      recipe_id: 11,
      product_id: 4,
      amount: 1,
      qu_id: 12,
      note: null,
    });
    expect(close).toHaveBeenCalledWith({ kind: 'saved', id: 11 });
  });

  it('stops and reports when an ingredient save fails', async () => {
    const close = vi.fn();
    const saveRecipe = vi.fn().mockResolvedValue({ id: 12 });
    const saveIngredient = vi.fn().mockResolvedValue('Could not save ingredient');
    TestBed.configureTestingModule({
      providers: [
        { provide: UI_PLATFORM, useValue: 'web' },
        { provide: OVERLAY_HANDLE, useValue: { close } },
        { provide: CONFIRMER, useValue: { confirm: vi.fn() } },
        {
          provide: OVERLAY_DATA,
          useValue: {
            recipe: null,
            imported: importedDraft(),
            store: { saveRecipe, saveIngredient, deleteRecipe: vi.fn() } as unknown as RecipesStore,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(RecipeEditor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(close).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Could not save ingredient');
  });

  it('removes the cover before saving', async () => {
    const close = vi.fn();
    const saveRecipe = vi.fn().mockResolvedValue({ id: 13 });
    TestBed.configureTestingModule({
      providers: [
        { provide: UI_PLATFORM, useValue: 'web' },
        { provide: OVERLAY_HANDLE, useValue: { close } },
        { provide: CONFIRMER, useValue: { confirm: vi.fn() } },
        {
          provide: OVERLAY_DATA,
          useValue: {
            recipe: null,
            imported: importedDraft(),
            store: {
              saveRecipe,
              saveIngredient: vi.fn().mockResolvedValue(null),
              deleteRecipe: vi.fn(),
            } as unknown as RecipesStore,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(RecipeEditor);
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.link.danger')?.click();
    fixture.detectChanges();
    expect(el.querySelector('img')).toBeNull();
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(saveRecipe).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ picture_file_name: null }),
    );
  });
});
