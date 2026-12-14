import { TestBed } from '@angular/core/testing';
import * as v from 'valibot';
import productsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import volatileFixture from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { json } from '../../../testing/product-routes';
import { getStock, getVolatileStock } from '../../api/grocy/stock';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CLOCK } from '../clock/clock';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { StockStore } from '../stock/stock.store';
import { ProductSearch } from './product-search';

const items = v.parse(getStock().schema, stockFixture.response.body);
const volatile = v.parse(getVolatileStock(5).schema, volatileFixture.response.body);

function setup(catalog = recordedOutcome(productsFixture), stocked = true) {
  const http = new RoutedHttpPort([
    [/GET .*objects\/products/, () => catalog],
    [/GET .*/, () => json([])],
  ]);
  TestBed.configureTestingModule({
    providers: [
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
  const store = TestBed.inject(StockStore);
  const refresh = vi.spyOn(store, 'refresh').mockResolvedValue();
  if (stocked) {
    store.restore({
      items,
      volatile,
      groups: [],
      locations: [
        [2, 'Fridge'],
        [3, 'Freezer'],
        [4, 'Pantry'],
      ],
      units: [[4, { name: 'Pot', namePlural: 'Pots' }]],
      dueSoonDays: 5,
      savedAt: new Date().toISOString(),
    });
  }
  return { refresh, search: TestBed.inject(ProductSearch) };
}

describe('ProductSearch', () => {
  it('finds products by any part of the name with amount, location and status', async () => {
    const { search } = setup();
    await search.load();
    const [yoghurt] = search.results('  YOG ');
    expect(yoghurt).toMatchObject({
      productId: 3,
      name: 'Greek yoghurt',
      summary: '2 Pots · Fridge',
      status: 'dueSoon',
    });
    expect(yoghurt?.item?.productId).toBe(3);
    expect(search.results('')).toEqual([]);
  });

  it('puts names starting with the query first and keeps at most five', async () => {
    const { search } = setup(
      json(
        ['Milk chocolate', 'Oat milk', 'Milk', 'Almond milk', 'Soy milk', 'Rice milk'].map(
          (name, index) => ({ ...productsFixture.response.body[0], id: 100 + index, name }),
        ),
      ),
    );
    await search.load();
    expect(search.results('milk').map((result) => result.name)).toEqual([
      'Milk',
      'Milk chocolate',
      'Almond milk',
      'Oat milk',
      'Rice milk',
    ]);
  });

  it('shows products without stock as 0 with nothing to book against', async () => {
    const { search } = setup(
      json([{ ...productsFixture.response.body[0], id: 50, name: 'Tahini', location_id: 4 }]),
    );
    await search.load();
    expect(search.results('tahini')[0]).toMatchObject({
      summary: '0 · Pantry',
      status: null,
      item: null,
    });
  });

  it('searches the stock list until the product list arrives, and loads stock when empty', async () => {
    const first = setup({ kind: 'network' });
    await first.search.load();
    expect(first.search.results('peas').map((result) => result.name)).toEqual(['Frozen peas']);
    expect(first.refresh).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const empty = setup(recordedOutcome(productsFixture), false);
    await empty.search.load();
    expect(empty.refresh).toHaveBeenCalledTimes(1);
  });
});
