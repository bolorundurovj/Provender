import { it, expect } from 'vitest';
import { testClient } from '../support/testenv';
import {
  deleteUser,
  hierarchy,
  permissions,
  profile,
  savePermissions,
  saveUser,
  users,
} from '../../src/app/api/grocy/accounts';

it('creates, restricts, updates and removes a disposable user', async () => {
  const client = testClient();
  const me = await client.request(profile());
  expect(me.ok).toBe(true);
  const tree = await client.request(hierarchy());
  if (!tree.ok) throw new Error('Permission list unavailable');
  const stock = tree.value.find((p) => p.name === 'STOCK');
  if (!stock) throw new Error('Stock permission unavailable');
  const data = {
    username: 'pvtest' + crypto.randomUUID().slice(0, 8),
    first: 'Test',
    last: 'User',
  };
  const result = await client.request(saveUser(data, null, crypto.randomUUID()));
  if (!result.ok) throw new Error('Unable to create test user');
  const list = await client.request(users());
  const created = list.ok ? list.value.find((row) => row.username === data.username) : null;
  if (!created) throw new Error('Created user not found');
  try {
    expect((await client.request(savePermissions(created.id, [stock.id]))).ok).toBe(true);
    expect(await client.request(permissions(created.id))).toEqual({ ok: true, value: [stock.id] });
    expect((await client.request(saveUser({ ...data, last: 'Updated' }, created, null))).ok).toBe(
      true,
    );
    const changed = await client.request(users());
    expect(changed.ok && changed.value.find((row) => row.id === created.id)?.last).toBe('Updated');
    expect((await client.request(saveUser(data, created, crypto.randomUUID()))).ok).toBe(true);
  } finally {
    expect((await client.request(deleteUser(created.id))).ok).toBe(true);
  }
  const after = await client.request(users());
  expect(after.ok && after.value.every((row) => row.id !== created.id)).toBe(true);
});
