import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Api } from '../../api/core/api.service';
import { RecipeImportService } from './recipe-import.service';
import { RecipeMappingsStore } from './recipe-mappings.store';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import type { ParsedRecipe } from '../../api/recipe-import/schema-org';

const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

const recipe: ParsedRecipe = {
  name: 'Soup',
  description: 'Warm',
  yieldText: '4 servings',
  ingredients: ['2 carrots', 'salt to taste'],
  instructions: [{ kind: 'step', text: 'Boil.' }],
  prepTime: 'PT5M',
  cookTime: 'PT10M',
  totalTime: 'PT15M',
  author: 'Ada',
  images: ['https://blog.example/soup.jpg'],
};

describe('RecipeImportService.buildDraft', () => {
  it('loads the catalog, imports the cover and keeps unresolved lines', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        value: [{ id: 2, name: 'Carrots', quantityUnitStockId: 12, picture_file_name: null }],
      })
      .mockResolvedValueOnce({ ok: true, value: [{ id: 12, name: 'piece' }] })
      .mockResolvedValueOnce({ ok: true, value: [] });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: RequestInfo | URL) => {
        const url =
          input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
        if (url.includes('soup.jpg')) {
          return Promise.resolve(
            new Response(jpegBytes, {
              status: 200,
              headers: { 'Content-Type': 'image/jpeg' },
            }),
          );
        }
        return Promise.resolve(new Response('nope', { status: 404 }));
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { request } },
        { provide: PREFERENCE_STORE, useValue: { get: () => null, set: vi.fn() } },
        {
          provide: RecipeMappingsStore,
          useValue: {
            mappings: () => [{ lineKey: 'carrots', productId: 2, unitId: 12 }],
            remember: vi.fn(),
            forget: vi.fn(),
          },
        },
      ],
    });
    const service = TestBed.inject(RecipeImportService);
    const draft = await service.buildDraft(
      {
        ...recipe,
        instructions: [
          ...recipe.instructions,
          {
            kind: 'section',
            name: 'Serve',
            steps: [
              { kind: 'step', text: 'Season.' },
              { kind: 'step', text: 'Pour.' },
            ],
          },
        ],
      },
      'https://blog.example/soup',
    );
    expect(draft.stepCount).toBe(3);
    expect(draft.baseServings).toBeNull();
    expect(draft.cover?.mime).toBe('image/jpeg');
    expect(draft.cover?.filename).toMatch(/\.jpg$/);
    expect(draft.matches[0]?.productId).toBe(2);
    expect(draft.matches[1]?.action).toBe('note');
    expect(draft.description).toContain('Prep 5m');
    expect(service.countForStock(draft).stock).toBe(1);
    expect(service.countForStock(draft).notes).toBe(1);
    vi.unstubAllGlobals();
  });

  it('accepts an explicit recipe choice from preview', async () => {
    const html = `<!doctype html><html><head>
<script type="application/ld+json">
[{"@type":"Recipe","name":"Soup","recipeIngredient":["1 carrot"],"recipeInstructions":["Boil."]},
 {"@type":"Recipe","name":"Stew","recipeIngredient":["1 potato"],"recipeInstructions":["Simmer."]}]
</script></head><body></body></html>`;
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } }),
        ),
    );
    const request = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, value: [] })
      .mockResolvedValueOnce({ ok: true, value: [] })
      .mockResolvedValueOnce({ ok: true, value: [] });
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
    const outcome = await service.preview('https://blog.example/many', {
      ...recipe,
      name: 'Stew',
      ingredients: ['1 potato'],
    });
    expect(outcome.status).toBe('review');
    if (outcome.status === 'review') {
      expect(outcome.draft.name).toBe('Stew');
    }
    vi.unstubAllGlobals();
  });
});
