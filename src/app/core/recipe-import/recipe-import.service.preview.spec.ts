import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Api } from '../../api/core/api.service';
import { RecipeImportService } from './recipe-import.service';
import { RecipeMappingsStore } from './recipe-mappings.store';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';

const html = `<!doctype html><html><head>
<script type="application/ld+json">
{"@type":"Recipe","name":"Baked eggs","recipeYield":"2","recipeIngredient":["1 egg"],"recipeInstructions":["Bake."]}
</script></head><body></body></html>`;

describe('RecipeImportService.preview', () => {
  function setup(fetchImpl: () => Promise<Response>, request = vi.fn()) {
    vi.stubGlobal('fetch', fetchImpl);
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { request } },
        { provide: PREFERENCE_STORE, useValue: { get: () => null, set: vi.fn() } },
        {
          provide: RecipeMappingsStore,
          useValue: {
            mappings: () => [{ lineKey: 'egg', productId: 4, unitId: 12 }],
            remember: vi.fn(),
            forget: vi.fn(),
          },
        },
      ],
    });
    return { service: TestBed.inject(RecipeImportService), request };
  }

  it('returns a blocked outcome for private urls without fetching', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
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
    const outcome = await service.preview('http://127.0.0.1/recipe');
    expect(outcome).toMatchObject({ status: 'failed', reason: 'blocked' });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('returns a failed outcome when the page cannot be read', async () => {
    const { service } = setup(() => Promise.resolve(new Response('nope', { status: 500 })));
    expect(await service.preview('https://blog.example/eggs')).toMatchObject({
      status: 'failed',
      reason: 'error',
    });
    vi.unstubAllGlobals();
  });

  it('returns no-recipe when the page has no recipe data', async () => {
    const { service } = setup(() =>
      Promise.resolve(
        new Response('<html><head></head><body></body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );
    expect(await service.preview('https://blog.example/eggs')).toMatchObject({
      status: 'failed',
      reason: 'no-recipe',
    });
    vi.unstubAllGlobals();
  });

  it('asks for a recipe choice when several are published', async () => {
    const broken = `<!doctype html><html><head>
<script type="application/ld+json">
[{"@type":"Recipe","name":"Baked eggs","recipeIngredient":["1 egg"],"recipeInstructions":["Bake."]},{"@type":"Recipe","name":"Waffles","recipeIngredient":["1 egg"],"recipeInstructions":["Bake."]}]
</script></head><body></body></html>`;
    const { service } = setup(() =>
      Promise.resolve(
        new Response(broken, { status: 200, headers: { 'Content-Type': 'text/html' } }),
      ),
    );
    const outcome = await service.preview('https://blog.example/eggs');
    expect(outcome.status).toBe('needs-recipe-choice');
    if (outcome.status === 'needs-recipe-choice') {
      expect(outcome.recipes.map((row) => row.name)).toEqual(['Baked eggs', 'Waffles']);
    }
    vi.unstubAllGlobals();
  });

  it('builds a draft from one recipe and remembers mappings', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        value: [{ id: 4, name: 'Eggs', quantityUnitStockId: 12, picture_file_name: null }],
      })
      .mockResolvedValueOnce({ ok: true, value: [{ id: 12, name: 'piece' }] })
      .mockResolvedValueOnce({ ok: true, value: [] });
    const { service } = setup(
      () =>
        Promise.resolve(
          new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } }),
        ),
      request,
    );
    const outcome = await service.preview('https://blog.example/eggs');
    expect(outcome.status).toBe('review');
    if (outcome.status === 'review') {
      expect(outcome.draft.name).toBe('Baked eggs');
      expect(outcome.draft.baseServings).toBe(2);
      expect(outcome.draft.source).toBe('blog.example/eggs');
      expect(outcome.draft.matches[0]?.productId).toBe(4);
      expect(outcome.draft.description).toContain('Source: https://blog.example/eggs');
      const first = outcome.draft.matches[0];
      if (first) service.remember(first, 4, 12);
      service.forget('egg');
    }
    vi.unstubAllGlobals();
  });
});
