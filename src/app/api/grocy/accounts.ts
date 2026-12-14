import * as v from 'valibot';
import type { ApiRequest } from '../core/api-client';
import { id, nullableText } from './schema-helpers';

const person = v.pipe(
  v.object({
    id,
    username: v.string(),
    first_name: nullableText,
    last_name: nullableText,
    picture_file_name: nullableText,
    display_name: nullableText,
  }),
  v.transform((row) => ({
    id: row.id,
    username: row.username,
    first: row.first_name ?? '',
    last: row.last_name ?? '',
    picture: row.picture_file_name,
    displayName: row.display_name ?? row.username,
  })),
);
export type Person = v.InferOutput<typeof person>;
export type Profile = Pick<Person, 'username' | 'first' | 'last'>;
export interface Permission {
  id: number;
  name: string;
  parent: number | null;
}
export function profile(): ApiRequest<Person> {
  return {
    service: 'grocy',
    method: 'GET',
    path: 'user',
    schema: v.pipe(
      v.tuple([person]),
      v.transform(([user]) => user),
    ),
  };
}
export function users(): ApiRequest<Person[]> {
  return { service: 'grocy', method: 'GET', path: 'users', schema: v.array(person) };
}
export function permissions(userId: number): ApiRequest<number[]> {
  return {
    service: 'grocy',
    method: 'GET',
    path: 'users/' + String(userId) + '/permissions',
    schema: v.pipe(
      v.array(v.object({ user_id: id, permission_id: id })),
      v.transform((rows) =>
        rows.filter((row) => row.user_id === userId).map((row) => row.permission_id),
      ),
    ),
  };
}
export function hierarchy(): ApiRequest<Permission[]> {
  return {
    service: 'grocy',
    method: 'GET',
    path: 'objects/permission_hierarchy',
    schema: v.array(v.object({ id, name: v.string(), parent: v.nullable(id) })),
  };
}
export function saveUser(
  data: Profile,
  existing: Person | null,
  password: string | null,
): ApiRequest<null> {
  return {
    service: 'grocy',
    method: existing ? 'PUT' : 'POST',
    path: existing ? 'users/' + String(existing.id) : 'users',
    body: {
      type: 'json',
      value: {
        username: data.username.trim(),
        first_name: data.first.trim(),
        last_name: data.last.trim(),
        picture_file_name: existing?.picture ?? null,
        password,
      },
    },
    schema: v.null(),
  };
}
export function savePermissions(userId: number, ids: number[]): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'PUT',
    path: 'users/' + String(userId) + '/permissions',
    body: { type: 'json', value: { permissions: ids } },
    schema: v.null(),
  };
}
export function deleteUser(userId: number): ApiRequest<null> {
  return { service: 'grocy', method: 'DELETE', path: 'users/' + String(userId), schema: v.null() };
}
