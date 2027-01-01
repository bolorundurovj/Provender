import { TestBed } from '@angular/core/testing';
import recipesFixture from '../../../../test/fixtures/grocy/4.7.1/objects-recipes.json';
import fulfillmentFixture from '../../../../test/fixtures/grocy/4.7.1/recipes-fulfillment.json';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { json } from '../../../testing/product-routes';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { RecipeSearch } from './recipe-search';

function setup(recipes = recordedOutcome(recipesFixture)) {
  const more = [
    { ...recipesFixture.response.body[3], id: 2, name: 'Pea soup' },
    { ...recipesFixture.response.body[3], id: 3, name: 'Green peas and ham' },
  ];
  const http = new RoutedHttpPort([
    [/GET .*objects\/recipes/, () => recipes],
    [/GET .*recipes\/fulfillment/, () => recordedOutcome(fulfillmentFixture)],
    [/GET .*/, () => json([])],
  ]);
  TestBed.configureTestingModule({
    providers: [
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
  return { search: TestBed.inject(RecipeSearch), more };
}

describe('RecipeSearch', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('finds normal recipes by name with whether the stock covers them', async () => {
    const { search } = setup();
    await search.load();
    expect(search.results('toast')).toEqual([{ recipeId: 1, name: 'Peas on toast', enough: true }]);
    expect(search.results('2026')).toEqual([]);
    expect(search.results('  ')).toEqual([]);
  });

  it('puts names that start with the query first', async () => {
    const { more } = setup();
    TestBed.resetTestingModule();
    const { search } = setup(json([...recipesFixture.response.body, ...more]));
    await search.load();
    expect(search.results('pea').map((r) => [r.name, r.enough])).toEqual([
      ['Pea soup', false],
      ['Peas on toast', true],
      ['Green peas and ham', false],
    ]);
  });

  it('stays empty when Grocy cannot list the recipes', async () => {
    const { search } = setup({
      kind: 'response',
      response: {
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error_message: 'No' }),
      },
    });
    await search.load();
    expect(search.results('peas')).toEqual([]);
  });
});
