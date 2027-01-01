import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CONFIRMER } from '../../core/notifications/confirmer';
import { OVERLAY_DATA, OVERLAY_HANDLE } from '../../ui/overlay/overlay-ref';
import { UI_PLATFORM } from '../../platform/platform';
import { RecipeEditor, type RecipeEditorData } from './recipe-editor';
import { IngredientEditor, type IngredientEditorData } from './ingredient-editor';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { ProductPictures } from '../../core/products/product-pictures';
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
    const uploadCover = vi.fn().mockResolvedValue(null);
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
              saveIngredient,
              uploadCover,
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
    expect(el.querySelector('img')?.getAttribute('src')).toBe('https://blog.example/eggs.jpg');
    expect(el.textContent).toContain('Eggs');

    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(uploadCover).toHaveBeenCalledWith(importedDraft().cover);
    expect(saveRecipe).toHaveBeenCalledWith(null, {
      name: 'Baked eggs',
      base_servings: 2,
      description: '<p>Method</p><p><strong>Notes</strong></p><ul><li>salt to taste</li></ul>',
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
            store: {
              saveRecipe,
              saveIngredient,
              uploadCover: vi.fn().mockResolvedValue(null),
              deleteRecipe: vi.fn(),
            } as unknown as RecipesStore,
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

    saveIngredient.mockResolvedValue(null);
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(saveRecipe).toHaveBeenLastCalledWith(12, expect.anything());
    expect(saveIngredient).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledWith({ kind: 'saved', id: 12 });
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
              uploadCover: vi.fn(),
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

describe('RecipeEditor rows and cover', () => {
  function setup(data: Partial<RecipeEditorData>, platform: 'web' | 'android' = 'web') {
    const close = vi.fn();
    const open = vi.fn();
    const store = {
      saveRecipe: vi.fn().mockResolvedValue({ id: 20 }),
      saveIngredient: vi.fn().mockResolvedValue(null),
      uploadCover: vi.fn().mockResolvedValue(null),
      deleteRecipe: vi.fn(),
      loadEditorCatalog: vi.fn(),
      ingredientUnits: () => [{ id: 3, name: 'Can' }],
      ingredientProducts: () => [{ id: 8, name: 'Tomatoes' }],
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: UI_PLATFORM, useValue: platform },
        { provide: OVERLAY_HANDLE, useValue: { close } },
        { provide: CONFIRMER, useValue: { confirm: vi.fn() } },
        { provide: OverlayService, useValue: { open } },
        { provide: ProductPictures, useValue: { load: vi.fn().mockResolvedValue(null) } },
        {
          provide: OVERLAY_DATA,
          useValue: {
            recipe: null,
            store: store as unknown as RecipesStore,
            ...data,
          } satisfies RecipeEditorData,
        },
      ],
    });
    const fixture = TestBed.createComponent(RecipeEditor);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = () =>
      [...el.querySelectorAll('.ingredients li > span')].map((e) => e.textContent.trim());
    const click = (selector: string) => {
      el.querySelector<HTMLButtonElement>(selector)?.click();
      fixture.detectChanges();
    };
    const editorData = (call: number) =>
      (open.mock.calls[call]?.[1] as { data: IngredientEditorData }).data;
    return { fixture, el, store, open, close, rows, click, editorData };
  }

  it('adds, edits and removes draft ingredients and notes before creating the recipe', async () => {
    const { fixture, el, store, open, rows, click, editorData } = setup({
      imported: importedDraft(),
    });
    expect(rows()).toEqual(['1 piece Eggs', 'salt to taste Added to the notes']);

    click('.field__head button');
    expect(open).toHaveBeenCalledWith(
      IngredientEditor,
      expect.objectContaining({ label: 'Add ingredient' }),
    );
    expect(editorData(0).item).toBeNull();
    editorData(0).draft?.save({ product_id: 8, amount: 2, qu_id: 3, note: 'chopped' });
    fixture.detectChanges();
    expect(rows()[1]).toBe('2 Can Tomatoes, chopped');

    click('[aria-label="Edit 1 piece Eggs"]');
    expect(editorData(1).item).toMatchObject({ product_id: 4, recipe_amount: 1, qu_id: 12 });
    editorData(1).draft?.save({ product_id: 8, amount: 4, qu_id: null, note: null });
    fixture.detectChanges();
    expect(rows()[0]).toBe('4 Tomatoes');

    click('[aria-label="Edit 4 Tomatoes"]');
    editorData(2).draft?.remove();
    fixture.detectChanges();
    click('[aria-label="Remove salt to taste"]');
    expect(rows()).toEqual(['2 Can Tomatoes, chopped']);

    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(store.saveRecipe).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ description: '<p>Method</p>' }),
    );
    expect(store.saveIngredient.mock.calls).toEqual([
      [null, { recipe_id: 20, product_id: 8, amount: 2, qu_id: 3, note: 'chopped' }],
    ]);
  });

  it('keeps the picture of an edited recipe and replaces it with a chosen file', async () => {
    const recipe = {
      id: 5,
      name: 'Soup',
      description: null,
      type: 'normal',
      base_servings: 2,
      desired_servings: 2,
      picture_file_name: 'soup.jpg',
    };
    const { fixture, el, store, click } = setup({ recipe }, 'android');
    expect(el.querySelector('.ingredients, .field__head')).toBeNull();
    expect(el.querySelector('pv-product-picture')).toBeTruthy();
    expect(el.querySelector('.cover__actions button')?.textContent).toContain('Replace image');
    expect([...el.querySelectorAll('[type="submit"]')].map((b) => b.textContent.trim())).toEqual([
      'Save',
      'Save',
    ]);
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(store.saveRecipe).toHaveBeenLastCalledWith(
      5,
      expect.objectContaining({ picture_file_name: 'soup.jpg' }),
    );
    expect(store.uploadCover).not.toHaveBeenCalled();

    const input = el.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('Missing file input');
    const pick = (file: File) => {
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
    };
    pick(new File(['text'], 'notes.txt', { type: 'text/plain' }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('JPEG, PNG or WebP');

    pick(
      new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])], 'a.jpg', {
        type: 'image/jpeg',
      }),
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('.cover img')?.getAttribute('src')).toMatch(
        /^data:image\/jpeg;base64,/,
      );
    });
    expect(el.querySelector('[role="alert"]')).toBeNull();
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    const uploaded = store.uploadCover.mock.calls[0]?.[0] as { filename: string };
    expect(uploaded.filename).toMatch(/\.jpg$/);
    expect(store.saveRecipe).toHaveBeenLastCalledWith(
      5,
      expect.objectContaining({ picture_file_name: uploaded.filename }),
    );

    click('.link.danger');
    expect(el.querySelector('.cover__actions button')?.textContent).toContain('Add image');
    store.uploadCover.mockClear();
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(store.uploadCover).not.toHaveBeenCalled();
    expect(store.saveRecipe).toHaveBeenLastCalledWith(
      5,
      expect.objectContaining({ picture_file_name: null }),
    );
  });

  it('stops before saving the recipe when the cover upload fails', async () => {
    const { fixture, el, store, close } = setup({ imported: importedDraft() });
    store.uploadCover.mockResolvedValue('Could not upload the cover image.');
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(store.saveRecipe).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Could not upload');
  });
});

describe('IngredientEditor for a draft recipe', () => {
  it('hands the row back instead of writing to Grocy', async () => {
    const close = vi.fn();
    const save = vi.fn();
    const remove = vi.fn();
    const store = {
      loadEditorCatalog: vi.fn(),
      ingredientProducts: () => [{ id: 8, name: 'Tomatoes', quantityUnitStockId: 3 }],
      ingredientUnits: () => [{ id: 3, name: 'Can' }],
      saveIngredient: vi.fn(),
      deleteIngredient: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: UI_PLATFORM, useValue: 'web' },
        { provide: OVERLAY_HANDLE, useValue: { close } },
        {
          provide: OVERLAY_DATA,
          useValue: {
            recipeId: 0,
            item: { recipe_pos_id: 1, product_id: 8, recipe_amount: 2, qu_id: 3, note: null },
            store: store as unknown as RecipesStore,
            draft: { save, remove },
          } satisfies IngredientEditorData,
        },
      ],
    });
    const fixture = TestBed.createComponent(IngredientEditor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(save).toHaveBeenCalledWith({ product_id: 8, amount: 2, qu_id: 3, note: null });
    el.querySelector<HTMLButtonElement>('button.danger')?.click();
    await fixture.whenStable();
    expect(remove).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledTimes(2);
    expect(store.saveIngredient).not.toHaveBeenCalled();
    expect(store.deleteIngredient).not.toHaveBeenCalled();
  });
});
