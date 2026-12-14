import catalog from '../../../../test/fixtures/grocy/4.7.1/meal-catalog.json';
import status from '../../../../test/fixtures/grocy/4.7.1/meal-check.json';
import plan from '../../../../test/fixtures/grocy/4.7.1/meal-today.json';
import sections from '../../../../test/fixtures/grocy/4.7.1/objects-meal_plan_sections.json';
import products from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { CLOCK } from '../clock/clock';
import { StockStore } from '../stock/stock.store';
import { NOTIFIER, type Notification } from '../notifications/notifier';
import { MealPlanStore, weekKey } from './meal-plan.store';
function setup() {
  const http = new FakeHttpPort();
  const messages: Notification[] = [];
  TestBed.configureTestingModule({
    providers: [
      MealPlanStore,
      { provide: NOTIFIER, useValue: { show: (message: Notification) => messages.push(message) } },
      { provide: StockStore, useValue: { refresh: vi.fn() } },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 15, 12) },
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
  return { http, messages, store: TestBed.inject(MealPlanStore) };
}

describe('Meal plan', () => {
  it('keeps notes and fallback labels when a product is unavailable and orders sections', async () => {
    const { http, store } = setup();
    http.respond(...[catalog, status, plan, sections].map(recordedOutcome), { kind: 'network' });
    await store.start();
    const meal = store.current()[0];
    if (!meal) throw new Error('Missing meal');
    const item = { ...meal, recipe_id: null, product_id: 123, section_id: null };
    const note = { ...item, product_id: null, note: 'Lunch out' };
    expect(store.name(item)).toBe('Product');
    expect(store.name(note)).toBe('Lunch out');
    expect(store.name({ ...note, note: null })).toBe('Recipe');
    store.entries.set([meal, item, note]);
    expect(store.onDay(store.today)).toEqual([meal, item, note]);
    const product = products.response.body[0];
    if (!product) throw new Error('Missing recorded product');
    http.respond(...[catalog, status, plan, sections, products].map(recordedOutcome));
    await store.start();
    expect(store.name({ ...item, product_id: product.id })).toBe(product.name);
  });
  it('maps Grocy week keys across year boundaries', () => {
    expect(weekKey('2026-12-14')).toBe('2026-50');
    expect(weekKey('2027-01-01')).toBe('2027-00');
    expect(weekKey('2027-01-04')).toBe('2027-01');
  });
  it('links planned servings to the meal and the week totals', async () => {
    const { http, store } = setup();
    http.respond(...[catalog, status, plan, sections, products].map(recordedOutcome));
    await store.start();
    const meal = store.current()[0];
    if (!meal) throw new Error('Missing meal');
    expect(store.name(meal)).toBe('Peas on toast');
    expect(store.onDay(store.today)).toEqual([meal]);
    expect(store.section(meal)).toBe('');
    expect(store.shadow(meal)).toBe(-27);
    const missing = vi.spyOn(store, 'missing').mockResolvedValue();
    await store.addWeek();
    expect(missing).toHaveBeenCalledWith(store.totals()[0]?.id);
    store.offset.set(1);
    expect(store.totals()).toEqual([]);
    const change = vi.spyOn(store, 'changeMeal').mockResolvedValue(true);
    expect(await store.add(store.today, -1, null)).toBe(false);
    await store.add(store.today, -1, null, null, 'Lunch out');
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'note', note: 'Lunch out' }),
    );
    await store.add(store.today, -1, 1);
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'recipe', recipe_id: 1, recipe_servings: 1 }),
    );
    const p = store.products()[0];
    if (!p) throw new Error('Missing product');
    await store.add(store.today, -1, null, String(p.id), '', 2);
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'product',
        product_id: p.id,
        product_qu_id: p.quantityUnitStockId,
        product_amount: 2,
      }),
    );
  });
});
