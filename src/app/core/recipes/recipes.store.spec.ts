import f0 from '../../../../test/fixtures/grocy/4.7.1/objects-recipes.json';
import f1 from '../../../../test/fixtures/grocy/4.7.1/recipes-fulfillment.json';
import f2 from '../../../../test/fixtures/grocy/4.7.1/recipe-fulfillment-1.json';
import f3 from '../../../../test/fixtures/grocy/4.7.1/recipe-ingredients-1.json';
import f4 from '../../../../test/fixtures/grocy/4.7.1/recipe-scale.json';
import f5 from '../../../../test/fixtures/grocy/4.7.1/recipe-fulfillment-2.json';
import f6 from '../../../../test/fixtures/grocy/4.7.1/recipe-ingredients-2.json';
import f7 from '../../../../test/fixtures/grocy/4.7.1/recipe-fulfillment-4.json';
import f8 from '../../../../test/fixtures/grocy/4.7.1/recipe-ingredients-4.json';
import f9 from '../../../../test/fixtures/grocy/4.7.1/recipe-log-before.json';
import f10 from '../../../../test/fixtures/grocy/4.7.1/recipe-consume.json';
import f11 from '../../../../test/fixtures/grocy/4.7.1/recipe-log-after.json';
import f12 from '../../../../test/fixtures/grocy/4.7.1/recipe-undo.json';
import f13 from '../../../../test/fixtures/grocy/4.7.1/recipe-add.json';
import f14 from '../../../../test/fixtures/grocy/4.7.1/objects-meal_plan.json';
import f15 from '../../../../test/fixtures/grocy/4.7.1/objects-meal_plan_sections.json';
import f16 from '../../../../test/fixtures/grocy/4.7.1/meal-create.json';
import f17 from '../../../../test/fixtures/grocy/4.7.1/meal-with-note.json';
import f18 from '../../../../test/fixtures/grocy/4.7.1/meal-delete.json';
import objCreate from '../../../../test/fixtures/grocy/4.7.1/object-create.json';
import objUpdate from '../../../../test/fixtures/grocy/4.7.1/object-update.json';
import objDelete from '../../../../test/fixtures/grocy/4.7.1/object-delete.json';
import objProducts from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import objUnits from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { CLOCK } from '../clock/clock';
import { StockStore } from '../stock/stock.store';
import { NOTIFIER, type Notification } from '../notifications/notifier';
import { grocyOrder, RecipesStore, weekDays } from './recipes.store';
function setup() {
  const http = new FakeHttpPort();
  const messages: Notification[] = [];
  TestBed.configureTestingModule({
    providers: [
      RecipesStore,
      { provide: NOTIFIER, useValue: { show: (message: Notification) => messages.push(message) } },
      { provide: StockStore, useValue: { refresh: vi.fn() } },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 14, 12) },
      { provide: HTTP_PORT, useValue: http },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  return { http, messages, store: TestBed.inject(RecipesStore) };
}

const catalog = [f0, f1].map(recordedOutcome);
const detail = [f0, f1, f2, f3].map(recordedOutcome);
const plan = [f0, f1, f14, f15].map(recordedOutcome);
describe('Cooking', () => {
  it('does not replace an active load or submit a second change during it', async () => {
    const { store, http } = setup();
    http.respond(...detail);
    await Promise.all([store.load(1), store.load(null, true), store.missing(1)]);
    expect(store.recipe()?.id).toBe(1);
    expect(http.requests).toHaveLength(4);
  });
  it('reports rejected meal and shopping changes and reloads the plan', async () => {
    const { store, http, messages } = setup();
    const failure = { kind: 'network' } as const;
    http.respond(...catalog, failure, recordedOutcome(f15), failure, ...plan, failure, ...plan);
    await store.load(null, true);
    expect(store.error()).toBe(true);
    expect(await store.changeMeal(1)).toBe(false);
    expect(store.week()).toHaveLength(1);
    await store.missing(1);
    expect(messages.map((m) => m.message)).toEqual([
      expect.stringContaining('Could not confirm the meal'),
      expect.stringContaining('Could not confirm the shopping'),
    ]);
  });
  it('uses Grocy amounts and ignores shadow recipes and invalid quantities', async () => {
    const { store, http } = setup();
    http.respond(...detail, ...[f4, f5, f6, f4, f7, f8].map(recordedOutcome));
    await store.load(1);
    expect(store.list().map((r) => r.name)).toEqual(['Peas on toast']);
    await store.scale(0);
    await store.scale(2);
    expect(store.statuses().get(1)?.missing_products_count).toBe(1);
    expect(store.items()[0]?.recipe_amount).toBe(2);
    await store.scale(4);
    expect(store.statuses().get(1)?.missing_products_count).toBe(2);
    expect(store.recipe()?.desired_servings).toBe(4);
    await store.cook(1);
    expect(http.requests.some((r) => r.method === 'POST')).toBe(false);
  });
  it('orders ingredients like Grocy: ingredient group, then product group, nulls first', async () => {
    const { store, http } = setup();
    http.respond(...detail);
    await store.load(1);
    const [bread, peas] = store.items();
    if (!bread || !peas) throw new Error('Missing recorded ingredients');
    expect([bread.product_group, peas.product_group]).toEqual(['Bakery', 'Frozen']);
    const row = (base: typeof bread, ingredient: string | null, product: string | null) => ({
      ...base,
      ingredient_group: ingredient,
      product_group: product,
    });
    const rows = [
      row(peas, '2 Toppings', 'Frozen'),
      row(bread, '1 Dough', 'Frozen'),
      row(peas, '1 Dough', 'Bakery'),
      row(bread, null, null),
      row(peas, '1 Dough', null),
      row(bread, '1 Dough', 'Bakery'),
    ];
    expect(
      grocyOrder(rows).map((r) => [r.ingredient_group, r.product_group, r.product_name]),
    ).toEqual([
      [null, null, 'Bread'],
      ['1 Dough', null, 'Frozen peas'],
      ['1 Dough', 'Bakery', 'Frozen peas'],
      ['1 Dough', 'Bakery', 'Bread'],
      ['1 Dough', 'Frozen', 'Bread'],
      ['2 Toppings', 'Frozen', 'Frozen peas'],
    ]);
    expect(rows[0]?.ingredient_group).toBe('2 Toppings');
  });
  it('uploads a recipe cover and reports a failed upload', async () => {
    const { store, http } = setup();
    http.respond(
      { kind: 'response', response: { status: 204, contentType: '', body: '' } },
      { kind: 'timeout' },
    );
    const cover = { filename: 'soup.jpg', mime: 'image/jpeg', base64: 'AA==' };
    expect(await store.uploadCover(cover)).toBeNull();
    expect(http.requests[0]).toMatchObject({ method: 'PUT' });
    expect(http.requests[0]?.url).toContain('files/recipepictures/');
    expect(await store.uploadCover(cover)).toBe('Could not upload the cover image.');
  });
  it('loads ingredient product pictures once and retries after a failure', async () => {
    const { store, http } = setup();
    const withPicture = {
      ...objProducts,
      response: {
        ...objProducts.response,
        body: objProducts.response.body.map((p) =>
          p.id === 2 ? { ...p, picture_file_name: 'bread.jpg' } : p,
        ),
      },
    };
    http.respond({ kind: 'timeout' }, recordedOutcome(withPicture));
    await store.loadProductPictures();
    expect(store.productPictures().size).toBe(0);
    await Promise.all([store.loadProductPictures(), store.loadProductPictures()]);
    await store.loadProductPictures();
    expect([...store.productPictures()]).toEqual([[2, 'bread.jpg']]);
    expect(http.requests.filter((r) => r.url.includes('objects/products'))).toHaveLength(2);
  });
  it('offers undo only after finding the ingredient transaction', async () => {
    const { store, http, messages } = setup();
    http.respond(
      ...catalog,
      ...[f9, f10, f11].map(recordedOutcome),
      ...catalog,
      recordedOutcome(f12),
      ...catalog,
    );
    await store.load();
    await store.cook(1);
    messages[0]?.undo?.();
    await vi.waitFor(() => {
      expect(messages[1]?.message).toContain('undone');
    });
    expect(http.requests.filter((r) => r.method === 'POST').at(-1)?.url).toBe(f12.request.path);
  });
  it('handles an unavailable journal and a failed or untraceable consume', async () => {
    const { store, http, messages } = setup();
    const failed = { kind: 'network' } as const;
    http.respond(
      ...catalog,
      failed,
      ...catalog,
      recordedOutcome(f9),
      failed,
      ...catalog,
      recordedOutcome(f9),
      recordedOutcome(f10),
      failed,
      ...catalog,
    );
    await store.load();
    for (let i = 0; i < 3; i++) await store.cook(1);
    expect(messages.map((m) => m.message)).toEqual([
      'Could not confirm consumption. Check the stock journal.',
      'Could not confirm consumption. Check the stock journal.',
      'Consumed the ingredients of Peas on toast',
    ]);
    expect(messages.every((m) => !m.undo)).toBe(true);
  });
  it('adds missing products and reloads status', async () => {
    const { store, http, messages } = setup();
    http.respond(recordedOutcome(f13), ...catalog);
    await store.missing(1);
    expect(messages[0]?.message).toContain('added');
    expect(store.statuses().size).toBe(4);
  });
  it('shows failures and retries without repeating scale writes', async () => {
    const { store, http } = setup();
    const failed = { kind: 'timeout' } as const;
    http.respond(
      failed,
      recordedOutcome(f1),
      ...detail,
      failed,
      recordedOutcome(f4),
      failed,
      recordedOutcome(f3),
    );
    await store.load(1);
    expect(store.error()).toBe(true);
    await store.load(1);
    expect(store.error()).toBe(false);
    await store.scale(2);
    expect(store.error()).toBe(true);
    await store.scale(4);
    expect(store.error()).toBe(true);
    expect(http.requests.filter((r) => r.method === 'PUT')).toHaveLength(2);
  });
  it('includes days across the year boundary and reloads after adding and deleting notes', async () => {
    expect(weekDays(new Date(2027, 0, 3), 0)[0]).toBe('2026-12-28');
    const { store, http } = setup();
    http.respond(...plan, ...[f16, f0, f1, f17, f15, f18].map(recordedOutcome), ...plan);
    await store.load(null, true);
    expect(store.week()).toHaveLength(1);
    await store.changeMeal({
      day: '2026-12-15',
      type: 'note',
      note: 'Lunch out',
      section_id: -1,
      product_id: null,
      recipe_id: null,
      recipe_servings: 1,
      product_amount: 0,
      product_qu_id: null,
    });
    expect(store.week()).toHaveLength(2);
    await store.changeMeal(2);
    expect(store.week()).toHaveLength(1);
    store.offset.set(1);
    expect(store.week()).toHaveLength(0);
  });
  it('creates, updates and deletes recipes and ingredients', async () => {
    const { store, http, messages } = setup();
    http.respond(
      recordedOutcome(objProducts),
      recordedOutcome(objUnits),
      recordedOutcome(objCreate),
      ...catalog,
      recordedOutcome(objUpdate),
      ...catalog,
      recordedOutcome(objCreate),
      ...catalog,
      recordedOutcome(objUpdate),
      ...catalog,
      recordedOutcome(objDelete),
      ...catalog,
      recordedOutcome(objDelete),
      ...catalog,
    );
    await store.loadEditorCatalog();
    expect(store.ingredientProducts().length).toBeGreaterThan(0);
    expect(store.ingredientUnits().length).toBeGreaterThan(0);

    const created = await store.saveRecipe(null, {
      name: 'Soup',
      base_servings: 2,
      description: 'Simmer',
    });
    expect(created).toEqual({ id: Number(objCreate.response.body.created_object_id) });
    expect(
      await store.saveRecipe(1, { name: 'Peas on toast', base_servings: 2, description: null }),
    ).toEqual({ id: 1 });
    expect(
      await store.saveIngredient(null, {
        recipe_id: 1,
        product_id: 3,
        amount: 2,
        qu_id: 2,
        note: 'sliced',
      }),
    ).toBeNull();
    expect(
      await store.saveIngredient(5, {
        recipe_id: 1,
        product_id: 3,
        amount: 3,
        qu_id: 2,
        note: null,
      }),
    ).toBeNull();
    expect(await store.deleteIngredient(5)).toBeNull();
    const target = store.list()[0];
    if (!target) throw new Error('Missing recipe');
    expect(await store.deleteRecipe(target)).toBeNull();
    expect(messages.map((m) => m.message)).toContain('Soup added');
    expect(messages.map((m) => m.message)).toContain('Ingredient added');
    expect(messages.map((m) => m.message)).toContain('Ingredient removed');
  });
  it('returns errors when recipe or ingredient writes fail', async () => {
    const { store, http } = setup();
    const failed = { kind: 'network' } as const;
    http.respond(failed, failed, failed, failed, failed);
    expect(
      typeof (await store.saveRecipe(null, { name: 'Bad', base_servings: 1, description: null })),
    ).toBe('string');
    expect(
      typeof (await store.saveRecipe(1, { name: 'Bad', base_servings: 1, description: null })),
    ).toBe('string');
    expect(
      await store.deleteRecipe({
        id: 1,
        name: 'Bad',
        description: null,
        type: 'normal',
        desired_servings: 1,
        base_servings: 1,
      }),
    ).toBeTruthy();
    expect(
      await store.saveIngredient(null, {
        recipe_id: 1,
        product_id: 3,
        amount: 1,
        qu_id: null,
        note: null,
      }),
    ).toBeTruthy();
    expect(await store.deleteIngredient(1)).toBeTruthy();
  });
});
