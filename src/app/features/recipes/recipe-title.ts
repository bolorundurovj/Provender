import { inject } from '@angular/core';
import type { ResolveFn } from '@angular/router';
import { Api } from '../../api/core/api.service';
import { listObjects } from '../../api/grocy/objects';
import { recipes } from '../../api/grocy/recipes';
export const recipeTitle: ResolveFn<string> = async (route) => {
  const id = Number(route.paramMap.get('recipeId'));
  const result = await inject(Api).request(listObjects(recipes, { where: { id } }));
  return result.ok ? (result.value.find((r) => r.id === id)?.name ?? 'Recipe') : 'Recipe';
};
