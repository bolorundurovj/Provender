import { it, expect } from 'vitest';
import { testClient } from '../support/testenv';
import { listObjects } from '../../src/app/api/grocy/objects';
import { householdEntity } from '../../src/app/api/grocy/household-data';

it('reads additional Master data lists from Grocy', async () => {
  const client = testClient();
  for (const name of ['task_categories', 'userfields', 'chores', 'batteries'] as const) {
    const query = listObjects(householdEntity(name));
    const result = await client.request(query);
    if (!result.ok) throw new Error(result.error.kind + ' for ' + query.path);
    expect(Array.isArray(result.value)).toBe(true);
  }
});
