import * as v from 'valibot';
import { type ApiRequest, type QueryValue } from '../core/api-client';
import { type ApiError } from '../core/api-error';

export interface EntityDefinition<TModel, TInput> {
  readonly name: string;
  readonly schema: v.GenericSchema<unknown, TModel>;
  readonly toFields: (input: Partial<TInput>) => Record<string, unknown>;
  readonly fieldOfColumn: Readonly<Record<string, keyof TInput & string>>;
}

export interface ObjectQuery {
  readonly where?: Readonly<Record<string, string | number>>;
  readonly order?: string;
  readonly limit?: number;
}

const createdSchema = v.pipe(
  v.object({ created_object_id: v.union([v.string(), v.number()]) }),
  v.transform((result) => Number(result.created_object_id)),
  v.number(),
  v.integer(),
  v.minValue(1),
);

function definedFields(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

export function listObjects<M, I>(
  entity: EntityDefinition<M, I>,
  query: ObjectQuery = {},
): ApiRequest<readonly M[]> {
  const params: Record<string, QueryValue> = {};
  const conditions = Object.entries(query.where ?? {}).map(
    ([field, value]) => `${field}=${String(value)}`,
  );
  if (conditions.length > 0) {
    params['query[]'] = conditions;
  }
  if (query.order) {
    params['order'] = query.order;
  }
  if (query.limit !== undefined) {
    params['limit'] = query.limit;
  }
  return {
    service: 'grocy',
    method: 'GET',
    path: `objects/${entity.name}`,
    query: params,
    schema: v.array(entity.schema),
  };
}

export function getObject<M, I>(entity: EntityDefinition<M, I>, id: number): ApiRequest<M> {
  return {
    service: 'grocy',
    method: 'GET',
    path: `objects/${entity.name}/${String(id)}`,
    schema: entity.schema,
  };
}

export function createObject<M, I>(entity: EntityDefinition<M, I>, input: I): ApiRequest<number> {
  return {
    service: 'grocy',
    method: 'POST',
    path: `objects/${entity.name}`,
    body: { type: 'json', value: definedFields(entity.toFields(input)) },
    schema: createdSchema,
  };
}

export function updateObject<M, I>(
  entity: EntityDefinition<M, I>,
  id: number,
  changes: Partial<I>,
): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'PUT',
    path: `objects/${entity.name}/${String(id)}`,
    body: { type: 'json', value: definedFields(entity.toFields(changes)) },
    schema: v.null(),
  };
}

export function deleteObject<M, I>(entity: EntityDefinition<M, I>, id: number): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'DELETE',
    path: `objects/${entity.name}/${String(id)}`,
    schema: v.null(),
  };
}

export type FieldErrorReason = 'duplicate' | 'required';

export interface FieldError<I> {
  readonly field: keyof I & string;
  readonly reason: FieldErrorReason;
  readonly message: string;
}

const CONSTRAINT_PATTERN = /(UNIQUE|NOT NULL) constraint failed: (\w+)\.(\w+)/;

export function fieldErrorFrom<M, I>(
  entity: EntityDefinition<M, I>,
  error: ApiError,
): FieldError<I> | null {
  if (error.kind !== 'Validation') {
    return null;
  }
  const match = CONSTRAINT_PATTERN.exec(error.message);
  if (match?.[2] !== entity.name) {
    return null;
  }
  const field = entity.fieldOfColumn[match[3] ?? ''];
  if (!field) {
    return null;
  }
  return {
    field,
    reason: match[1] === 'UNIQUE' ? 'duplicate' : 'required',
    message: error.message,
  };
}
