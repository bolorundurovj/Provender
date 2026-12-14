import * as v from 'valibot';
import { type ApiRequest } from '../core/api-client';
import { type EntityDefinition } from './objects';
import { id, nullableId, nullableText, flag } from './schema-helpers';

export type HouseholdKind = 'chores' | 'tasks' | 'batteries';

export const CHORE_PERIOD_TYPES = [
  { value: 'manually', label: 'Manual' },
  { value: 'hourly', label: 'Hourly' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'adaptive', label: 'Adaptive' },
] as const;
export type ChorePeriodType = (typeof CHORE_PERIOD_TYPES)[number]['value'];

export const CHORE_ASSIGNMENT_TYPES = [
  { value: 'no-assignment', label: 'No assignment' },
  { value: 'who-least-did-first', label: 'Who least did first' },
  { value: 'random', label: 'Random' },
  { value: 'in-alphabetical-order', label: 'In alphabetical order' },
] as const;
export type ChoreAssignmentType = (typeof CHORE_ASSIGNMENT_TYPES)[number]['value'];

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
  name: v.optional(v.string()),
  description: v.optional(nullableText),
  period_type: v.string(),
  period_interval: v.nullable(v.number()),
  rollover: v.optional(flag),
  track_date_only: v.optional(flag),
  assignment_type: v.optional(nullableText),
  assignment_config: v.optional(nullableText),
  consume_product_on_execution: flag,
});

const task = v.object({
  id,
  name: v.string(),
  description: v.optional(nullableText),
  done: flag,
  due_date: nullableText,
  category_id: v.optional(nullableId),
  assigned_to_user_id: v.optional(nullableId),
  assigned_to_user: person,
  category: v.nullable(v.object({ name: v.string() })),
});

const battery = v.object({
  battery_id: id,
  last_tracked_time: nullableText,
  next_estimated_charge_time: nullableText,
  battery: v.object({
    name: v.string(),
    description: v.optional(nullableText),
    used_in: v.optional(nullableText),
    charge_interval_days: v.nullable(v.number()),
  }),
});

const taskCategorySchema = v.object({
  id,
  name: v.string(),
});
export type TaskCategory = v.InferOutput<typeof taskCategorySchema>;

export interface TaskInput {
  readonly name: string;
  readonly description: string | null;
  readonly due_date: string | null;
  readonly category_id: number | null;
  readonly assigned_to_user_id: number | null;
}

export interface ChoreInput {
  readonly name: string;
  readonly description: string | null;
  readonly period_type: ChorePeriodType;
  readonly period_interval: number;
  readonly rollover: 0 | 1;
  readonly track_date_only: 0 | 1;
  readonly assignment_type: ChoreAssignmentType;
  readonly assignment_config: string | null;
}

export interface BatteryInput {
  readonly name: string;
  readonly description: string | null;
  readonly used_in: string | null;
  readonly charge_interval_days: number;
}

export const taskEntity: EntityDefinition<{ id: number; name: string }, TaskInput> = {
  name: 'tasks',
  schema: v.object({ id, name: v.string() }),
  fieldOfColumn: { name: 'name' },
  toFields: (input) => ({ ...input }),
};

export const taskCategoryEntity: EntityDefinition<TaskCategory, { readonly name: string }> = {
  name: 'task_categories',
  schema: taskCategorySchema,
  fieldOfColumn: { name: 'name' },
  toFields: (input) => ({ ...input }),
};

export const choreEntity: EntityDefinition<{ id: number; name: string }, ChoreInput> = {
  name: 'chores',
  schema: v.object({ id, name: v.string() }),
  fieldOfColumn: { name: 'name' },
  toFields: (input) => ({ ...input }),
};

export const batteryEntity: EntityDefinition<{ id: number; name: string }, BatteryInput> = {
  name: 'batteries',
  schema: v.object({ id, name: v.string() }),
  fieldOfColumn: { name: 'name' },
  toFields: (input) => ({ ...input }),
};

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
