import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { OVERLAY_DATA, OVERLAY_HANDLE } from '../../ui/overlay/overlay-ref';
import { UI_PLATFORM } from '../../platform/platform';
import { RecipeImportDialog } from './recipe-import-dialog';
import {
  RecipeImportService,
  type RecipeDraft,
} from '../../core/recipe-import/recipe-import.service';
import type { IngredientMatch } from '../../core/recipe-import/ingredient-match';
import type { ParsedRecipe } from '../../api/recipe-import/schema-org';

interface Harness {
  preview: ReturnType<typeof vi.fn>;
  buildDraft: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  fixture: ReturnType<typeof TestBed.createComponent<RecipeImportDialog>>;
  el: HTMLElement;
  api: {
    start: () => Promise<void>;
    setUrl: (value: string) => void;
    useManual: () => void;
    cancel: () => void;
    removeCover: () => void;
    resolve: (match: IngredientMatch, action: 'note' | 'skip' | 'stock') => void;
    undo: (match: IngredientMatch) => void;
    setFilter: (filter: 'attention' | 'all') => void;
    pickProduct: (match: IngredientMatch, productId: number, name: string) => void;
    continueToEditor: () => void;
    chooseRecipe: (recipe: ParsedRecipe) => Promise<void>;
    paste: () => void;
  };
}

function match(partial: Partial<IngredientMatch>): IngredientMatch {
  return {
    line: {
      original: partial.line?.original ?? '1 egg',
      quantity: { kind: 'exact', amount: 1 },
      unit: null,
      name: 'egg',
      note: null,
      ...partial.line,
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
    suggestions: [{ id: 8, name: 'Egg whites', quantityUnitStockId: 12 }],
    ...partial,
  };
}

function draft(matches: IngredientMatch[], cover: boolean): RecipeDraft {
  return {
    sourceUrl: 'https://blog.example/eggs',
    source: 'blog.example/eggs',
    name: 'Baked eggs',
    baseServings: 2,
    description: '<p>Method</p>',
    stepCount: 1,
    matches,
    cover: cover ? { filename: 'a.jpg', mime: 'image/jpeg', base64: 'AA==' } : null,
    coverUrl: cover ? 'https://blog.example/eggs.jpg' : null,
  };
}

const recipe: ParsedRecipe = {
  name: 'Baked eggs',
  description: null,
  yieldText: '2',
  ingredients: ['1 egg'],
  instructions: [{ kind: 'step', text: 'Bake.' }],
  prepTime: null,
  cookTime: null,
  totalTime: null,
  author: null,
  images: [],
};

function setup(
  preview: ReturnType<typeof vi.fn>,
  buildDraft = vi.fn(),
  platform: 'web' | 'android' = 'web',
): Harness {
  const close = vi.fn();
  const service = {
    preview,
    buildDraft,
    countForStock: vi.fn().mockReturnValue({ stock: 1, notes: 0, skipped: 0, attention: 1 }),
    remember: vi.fn(),
    forget: vi.fn(),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: UI_PLATFORM, useValue: platform },
      { provide: OVERLAY_HANDLE, useValue: { close } },
      { provide: OVERLAY_DATA, useValue: {} },
      { provide: RecipeImportService, useValue: service },
    ],
  });
  const fixture = TestBed.createComponent(RecipeImportDialog);
  fixture.detectChanges();
  const instance = fixture.debugElement.componentInstance as unknown as Harness['api'];
  return {
    preview,
    buildDraft,
    close,
    fixture,
    el: fixture.nativeElement as HTMLElement,
    api: instance,
  };
}

describe('RecipeImportDialog', () => {
  it('imports a url and reviews the draft with attention rows', async () => {
    const preview = vi.fn().mockResolvedValue({
      status: 'review',
      draft: draft(
        [
          match({
            issue: 'no-product',
            productId: null,
            status: 'needs-attention',
            line: {
              original: '7 garlic cloves',
              quantity: { kind: 'exact', amount: 7 },
              unit: 'clove',
              name: 'garlic',
              note: null,
            },
          }),
          match({}),
        ],
        true,
      ),
      recipes: [recipe],
    });
    const harness = setup(preview);
    harness.api.setUrl('https://blog.example/eggs');
    await harness.api.start();
    harness.fixture.detectChanges();
    expect(harness.el.textContent).toContain('Review import');
    expect(harness.el.textContent).toContain('Source: blog.example/eggs');
    expect(harness.el.querySelector('.stats')?.textContent).toMatch(
      /2 ingredient lines · 1 step · \d+ need attention/,
    );
    expect(harness.el.querySelector('h3')?.textContent).toBe('Ingredients');
    expect(harness.el.querySelector('img')?.getAttribute('src')).toBe(
      'https://blog.example/eggs.jpg',
    );

    harness.api.removeCover();
    harness.fixture.detectChanges();
    expect(harness.el.querySelector('img')).toBeNull();

    const attention = match({
      issue: 'no-product',
      productId: null,
      status: 'needs-attention',
      line: {
        original: '7 garlic cloves',
        quantity: { kind: 'exact', amount: 7 },
        unit: 'clove',
        name: 'garlic',
        note: null,
      },
    });
    harness.api.resolve(attention, 'note');
    harness.api.setFilter('all');
    harness.fixture.detectChanges();
    expect(harness.el.textContent).toContain('All (2)');

    harness.api.pickProduct(attention, 8, 'Egg whites');
    harness.api.resolve(attention, 'stock');
    harness.api.undo(attention);
    harness.api.pickProduct(attention, 8, 'Egg whites');
    harness.api.continueToEditor();
    expect(harness.close).toHaveBeenCalledWith(expect.objectContaining({ kind: 'draft' }));
  });

  it('shows one full-width footer action per step on Android', async () => {
    const preview = vi
      .fn()
      .mockResolvedValue({ status: 'review', draft: draft([match({})], false), recipes: [recipe] });
    const harness = setup(preview, vi.fn(), 'android');
    const footer = () =>
      [...harness.el.querySelectorAll('.import__foot button')].map((b) => b.textContent.trim());
    expect(footer()).toEqual(['Import']);
    harness.api.setUrl('https://blog.example/eggs');
    await harness.api.start();
    harness.fixture.detectChanges();
    expect(footer()).toEqual(['Continue to editor']);
  });
  it('restores a row when its Undo is taken', async () => {
    const attention = match({
      issue: 'no-product',
      productId: null,
      status: 'needs-attention',
      line: {
        original: '7 garlic cloves',
        quantity: { kind: 'exact', amount: 7 },
        unit: 'clove',
        name: 'garlic',
        note: null,
      },
    });
    const preview = vi.fn().mockResolvedValue({
      status: 'review',
      draft: draft([attention], false),
      recipes: [recipe],
    });
    const harness = setup(preview);
    harness.api.setUrl('https://blog.example/eggs');
    await harness.api.start();
    harness.fixture.detectChanges();

    harness.api.resolve(attention, 'stock');
    harness.api.setFilter('all');
    harness.fixture.detectChanges();
    expect(harness.el.textContent).toContain('Unit confirmed');

    harness.api.undo(attention);
    harness.fixture.detectChanges();
    expect(harness.el.textContent).not.toContain('Unit confirmed');
    expect(harness.el.textContent).toContain('7 garlic cloves');
  });

  it('offers manual entry and shows fetch failures', async () => {
    const preview = vi.fn().mockResolvedValue({
      status: 'failed',
      reason: 'blocked',
      sourceUrl: 'https://127.0.0.1/x',
    });
    const harness = setup(preview);
    harness.api.useManual();
    expect(harness.close).toHaveBeenCalledWith({ kind: 'manual' });

    harness.api.setUrl('https://127.0.0.1/x');
    await harness.api.start();
    harness.fixture.detectChanges();
    expect(harness.el.textContent).toContain('cannot be fetched');

    preview.mockResolvedValueOnce({
      status: 'failed',
      reason: 'no-recipe',
      sourceUrl: 'https://blog.example/none',
    });
    await harness.api.start();
    harness.fixture.detectChanges();
    expect(harness.el.textContent).toContain('No recipe data');

    preview.mockResolvedValueOnce({
      status: 'failed',
      reason: 'error',
      sourceUrl: 'https://blog.example/x',
    });
    await harness.api.start();
    harness.fixture.detectChanges();
    expect(harness.el.textContent).toContain('could not be read');
  });

  it('lists recipe choices and cancels', async () => {
    const preview = vi.fn().mockResolvedValue({
      status: 'needs-recipe-choice',
      recipes: [recipe, { ...recipe, name: 'Waffles' }],
    });
    const buildDraft = vi.fn().mockResolvedValue(draft([match({})], false));
    const harness = setup(preview, buildDraft);
    harness.api.setUrl('https://blog.example/many');
    await harness.api.start();
    harness.fixture.detectChanges();
    expect(harness.api.chooseRecipe).toBeDefined();
    await harness.api.chooseRecipe(recipe);
    expect(buildDraft).toHaveBeenCalled();
    harness.api.cancel();
    expect(harness.close).toHaveBeenCalledWith({ kind: 'cancelled' });
  });

  it('tracks progress stages and aborts on cancel', async () => {
    const preview = vi.fn().mockResolvedValue({
      status: 'review',
      draft: draft([match({})], false),
      recipes: [recipe],
    });
    const harness = setup(preview);
    harness.api.setUrl('https://blog.example/eggs');
    const running = harness.api.start();
    harness.fixture.detectChanges();
    expect(harness.el.textContent).toContain('blog.example/eggs');
    harness.api.cancel();
    await running;
    expect(harness.close).toHaveBeenCalledWith({ kind: 'cancelled' });
  });

  it('pastes from the clipboard when available', async () => {
    const readText = vi.fn().mockResolvedValue('https://blog.example/paste');
    Object.defineProperty(navigator, 'clipboard', { value: { readText }, configurable: true });
    const harness = setup(vi.fn());
    harness.api.paste();
    await Promise.resolve();
    await Promise.resolve();
    expect(readText).toHaveBeenCalled();
  });
});
