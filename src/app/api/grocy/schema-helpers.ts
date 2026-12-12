import * as v from 'valibot';
import { type DueType, NEVER_DUE_DATE } from './stock.models';

export const id = v.pipe(v.number(), v.integer());
export const nullableId = v.nullable(id);
export const flag = v.pipe(
  v.picklist([0, 1]),
  v.transform((value) => value === 1),
);
export const date = v.pipe(v.string(), v.isoDate());
export const dueDate = v.pipe(
  v.nullable(date),
  v.transform((value) => (value === NEVER_DUE_DATE ? null : value)),
);
export const nullableText = v.nullable(v.string());

export const DUE_TYPES: Readonly<Record<1 | 2, DueType>> = { 1: 'bestBefore', 2: 'expiration' };
export const DUE_TYPE_CODES: Readonly<Record<DueType, 1 | 2>> = { bestBefore: 1, expiration: 2 };

export function flagValue(value: boolean | undefined): 0 | 1 | undefined {
  return value === undefined ? undefined : value ? 1 : 0;
}
