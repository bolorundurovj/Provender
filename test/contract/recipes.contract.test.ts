import { it, expect } from 'vitest';
import { testClient } from '../support/testenv';
import type { ApiRequest } from '../../src/app/api/core/api-client';
import { listObjects, updateObject } from '../../src/app/api/grocy/objects';
import {
  allFulfillment,
  fulfillment,
  ingredients,
  meals,
  sections,
  positions,
  recipes,
  recipeAction,
  recipeLog,
} from '../../src/app/api/grocy/recipes';
import { getStock } from '../../src/app/api/grocy/stock';
import { undoTransaction } from '../../src/app/api/grocy/bookings';

it('reads the plan, scales through Grocy and restores stock after cooking', async () => {
  const client = testClient();
  async function read<T>(request: ApiRequest<T>): Promise<T> {
    const result = await client.request(request);
    if (!result.ok) throw new Error(result.error.kind + ' for ' + request.path);
    return result.value;
  }
  await read(listObjects(meals));
  await read(listObjects(sections));
  const recipe = (await read(listObjects(recipes))).find((r) => r.name === 'Peas on toast');
  if (!recipe) throw new Error('Missing seeded recipe');
  const id = recipe.id;
  expect((await read(listObjects(positions, { where: { recipe_id: id } }))).length).toBe(2);
  expect((await read(allFulfillment())).some((r) => r.recipe_id === id)).toBe(true);
  const scale = (count: number) => read(updateObject(recipes, id, { desired_servings: count }));
  try {
    for (const count of [2, 4, 1]) {
      await scale(count);
      const rows = await read(listObjects(ingredients, { where: { recipe_id: id } }));
      expect(rows.find((r) => r.product_name === 'Bread')?.recipe_amount).toBe(count);
      expect((await read(fulfillment(id))).missing_products_count).toBe(
        rows.filter((r) => !r.need_fulfilled).length,
      );
    }
    expect((await read(fulfillment(id))).need_fulfilled).toBe(true);
    await read(recipeAction(id, 'add-not-fulfilled-products-to-shoppinglist'));
    const stock = async () =>
      (await read(getStock())).find((i) => i.product.name === 'Bread')?.amount ?? 0;
    const amount = await stock();
    const previous = (await read(recipeLog(id)))[0]?.id ?? 0;
    await read(recipeAction(id, 'consume'));
    const changes = await read(recipeLog(id, previous));
    const tx = changes[0]?.transaction_id;
    if (!tx || changes.some((c) => c.transaction_id !== tx))
      throw new Error('Cannot identify transaction');
    try {
      expect(await stock()).toBe(amount - 1);
    } finally {
      await read(undoTransaction(tx));
    }
    expect(await stock()).toBe(amount);
  } finally {
    await scale(recipe.desired_servings);
  }
});
