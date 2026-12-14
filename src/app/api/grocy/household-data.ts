import * as v from 'valibot';
import { id, nullableText } from './schema-helpers';
import type { EntityDefinition } from './objects';

const record = v.object({
  id,
  name: v.string(),
  caption: v.optional(nullableText),
  entity: v.optional(nullableText),
  type: v.optional(nullableText),
  period_type: v.optional(nullableText),
  charge_interval_days: v.optional(v.nullable(v.number())),
});
export type HouseholdRecord = v.InferOutput<typeof record>;
export type HouseholdInput = Omit<HouseholdRecord, 'id'>;
export type HouseholdEntity = 'chores' | 'batteries' | 'task_categories' | 'userfields';
export function householdEntity(
  name: HouseholdEntity,
): EntityDefinition<HouseholdRecord, HouseholdInput> {
  return {
    name,
    schema: record,
    fieldOfColumn: { name: 'name' },
    toFields: (input) => ({ ...input }),
  };
}
