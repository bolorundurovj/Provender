import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Api } from '../../api/core/api.service';
import catalog from '../../../../test/fixtures/grocy/4.7.1/objects-recipes.json';
import { recipeTitle } from './recipe-title';

it('resolves a recipe title and falls back for a missing recipe', async () => {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'recipes/:recipeId', title: recipeTitle, children: [] }]),
      {
        provide: Api,
        useValue: { request: () => Promise.resolve({ ok: true, value: catalog.response.body }) },
      },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl('/recipes/1');
  expect(router.routerState.snapshot.root.firstChild?.title).toBe('Peas on toast');
  await router.navigateByUrl('/recipes/999');
  expect(router.routerState.snapshot.root.firstChild?.title).toBe('Recipe');
});
