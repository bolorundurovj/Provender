import * as v from 'valibot';
import { type ApiRequest } from '../core/api-client';
import { id, nullableText, flag } from './schema-helpers';
export type HouseholdKind = 'chores' | 'tasks' | 'batteries';
const person = v.nullable(
  v.object({ display_name: v.optional(nullableText), username: v.optional(v.string()) }),
);
const chore = v.object({
  chore_id: id,
  chore_name: v.string(),
  last_tracked_time: nullableText,
  next_estimated_execution_time: nullableText,
  next_execution_assigned_user: person,
});
const schedule = v.object({
  id,
  period_type: v.string(),
  period_interval: v.nullable(v.number()),
  consume_product_on_execution: flag,
});
const task = v.object({
  id,
  name: v.string(),
  done: flag,
  due_date: nullableText,
  assigned_to_user: person,
  category: v.nullable(v.object({ name: v.string() })),
});
const battery = v.object({
  battery_id: id,
  last_tracked_time: nullableText,
  next_estimated_charge_time: nullableText,
  battery: v.object({ name: v.string(), charge_interval_days: v.nullable(v.number()) }),
});
function list<T>(path: string, schema: v.GenericSchema<unknown, T>): ApiRequest<T[]> {
  return { service: 'grocy', method: 'GET', path, schema: v.array(schema) };
}
export const getChores = (): ApiRequest<v.InferOutput<typeof chore>[]> => list('chores', chore);
export const getSchedules = (): ApiRequest<v.InferOutput<typeof schedule>[]> =>
  list('objects/chores', schedule);
export const getTasks = (): ApiRequest<v.InferOutput<typeof task>[]> => list('tasks', task);
export const getBatteries = (): ApiRequest<v.InferOutput<typeof battery>[]> =>
  list('batteries', battery);
export function householdAction(
  kind: HouseholdKind,
  recordId: number,
  undo = false,
): ApiRequest<{ id: number } | null> {
  const action = { chores: 'execute', tasks: 'complete', batteries: 'charge' }[kind];
  const prefix = {
    chores: 'chores/executions',
    tasks: 'tasks',
    batteries: 'batteries/charge-cycles',
  }[kind];
  return {
    service: 'grocy',
    method: 'POST',
    path: undo
      ? prefix + '/' + String(recordId) + '/undo'
      : kind + '/' + String(recordId) + '/' + action,
    body: { type: 'json', value: {} },
    schema: undo || kind === 'tasks' ? v.null() : v.object({ id }),
  };
}
