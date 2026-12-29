import * as v from 'valibot';
import type { ApiRequest } from '../core/api-client';
import { id, nullableId, nullableText, flag, date } from './schema-helpers';
import type { EntityDefinition } from './objects';

function entity<T extends object>(
  name: string,
  schema: v.GenericSchema<unknown, T>,
): EntityDefinition<T, T> {
  return { name, schema, toFields: (input) => ({ ...input }), fieldOfColumn: {} };
}
export interface RecipeInput {
  readonly name: string;
  readonly description: string | null;
  readonly base_servings: number;
  readonly desired_servings?: number;
  readonly type?: string;
  readonly picture_file_name?: string | null;
}
export interface IngredientInput {
  readonly recipe_id: number;
  readonly product_id: number;
  readonly amount: number;
  readonly qu_id: number | null;
  readonly note: string | null;
}
const recipeSchema = v.object({
  id,
  name: v.string(),
  description: nullableText,
  type: v.string(),
  desired_servings: v.number(),
  base_servings: v.number(),
  picture_file_name: v.optional(nullableText),
});
export const recipes: EntityDefinition<v.InferOutput<typeof recipeSchema>, RecipeInput> = {
  name: 'recipes',
  schema: recipeSchema,
  toFields: (input) => ({ ...input }),
  fieldOfColumn: { name: 'name' },
};
const positionSchema = v.object({
  id,
  recipe_id: id,
  product_id: nullableId,
  note: nullableText,
  amount: v.nullable(v.number()),
  qu_id: nullableId,
});
export const positions: EntityDefinition<v.InferOutput<typeof positionSchema>, IngredientInput> = {
  name: 'recipes_pos',
  schema: positionSchema,
  toFields: (input) => ({ ...input }),
  fieldOfColumn: {},
};
export const ingredients = entity(
  'recipes_pos_resolved',
  v.object({
    recipe_id: id,
    recipe_pos_id: id,
    product_id: nullableId,
    product_name: nullableText,
    qu_id: nullableId,
    stock_amount: v.nullable(v.number()),
    amount_on_shopping_list: v.nullable(v.number()),
    recipe_amount: v.nullable(v.number()),
    recipe_variable_amount: nullableText,
    missing_amount: v.nullable(v.number()),
    need_fulfilled: flag,
    need_fulfilled_with_shopping_list: flag,
    note: nullableText,
    ingredient_group: v.optional(nullableText, null),
    product_group: v.optional(nullableText, null),
  }),
);
export const sections = entity(
  'meal_plan_sections',
  v.object({ id, name: nullableText, sort_number: id }),
);
const entry = v.object({
  id,
  day: date,
  type: v.string(),
  section_id: nullableId,
  recipe_id: nullableId,
  recipe_servings: v.nullable(v.number()),
  product_id: nullableId,
  product_amount: v.nullable(v.number()),
  product_qu_id: nullableId,
  note: nullableText,
  done: flag,
});
export type Meal = v.InferOutput<typeof entry>;
export type NewMeal = Omit<Meal, 'id' | 'done'>;
export const meals: EntityDefinition<Meal, NewMeal> = {
  name: 'meal_plan',
  schema: entry,
  fieldOfColumn: {},
  toFields: (input) => ({ ...input }),
};
const status = v.object({
  recipe_id: id,
  need_fulfilled: flag,
  need_fulfilled_with_shopping_list: flag,
  missing_products_count: v.number(),
});
export type Fulfillment = v.InferOutput<typeof status>;
export type Recipe = v.InferOutput<typeof recipes.schema>;
export type Ingredient = v.InferOutput<typeof ingredients.schema>;
export type Section = v.InferOutput<typeof sections.schema>;
function read<T>(path: string, schema: v.GenericSchema<unknown, T>): ApiRequest<T> {
  return { service: 'grocy', method: 'GET', path, schema };
}
export const allFulfillment = (): ApiRequest<Fulfillment[]> =>
  read('recipes/fulfillment', v.array(status));
export const fulfillment = (recipeId: number): ApiRequest<Fulfillment> =>
  read('recipes/' + String(recipeId) + '/fulfillment', status);
export function recipeAction(
  recipeId: number,
  action: 'consume' | 'add-not-fulfilled-products-to-shoppinglist',
): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'POST',
    path: 'recipes/' + String(recipeId) + '/' + action,
    body: { type: 'json', value: {} },
    schema: v.null(),
  };
}
const log = v.object({
  id,
  recipe_id: id,
  product_id: id,
  transaction_id: v.string(),
  transaction_type: v.string(),
  undone: flag,
});
export function recipeLog(
  recipeId: number,
  since?: number,
): ApiRequest<v.InferOutput<typeof log>[]> {
  const where = ['recipe_id=' + String(recipeId)];
  if (since !== undefined) where.push('id>' + String(since));
  return {
    ...read('objects/stock_log', v.array(log)),
    query: { 'query[]': where, order: 'id:desc', ...(since === undefined ? { limit: 1 } : {}) },
  };
}
