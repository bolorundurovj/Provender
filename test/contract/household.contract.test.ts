import { describe, it, expect } from 'vitest';
import { testClient } from '../support/testenv';
import {
  getTasks,
  getBatteries,
  getChores,
  getSchedules,
  householdAction,
} from '../../src/app/api/grocy/household';
describe('Grocy household actions', () => {
  for (const kind of ['chores', 'tasks', 'batteries'] as const) {
    it('records and undoes ' + kind, async () => {
      const client = testClient();
      const chores = await client.request(getChores());
      const tasks = await client.request(getTasks());
      const batteries = await client.request(getBatteries());
      const schedule = await client.request(getSchedules());
      if (!chores.ok || !tasks.ok || !batteries.ok || !schedule.ok)
        throw new Error('Cannot load household data');
      const id = {
        chores: chores.value.find((c) => c.chore_name === 'Clean the fridge')?.chore_id,
        tasks: tasks.value.find((t) => t.name === 'Book boiler service')?.id,
        batteries: batteries.value.find((b) => b.battery.name === 'Kitchen scale')?.battery_id,
      }[kind];
      if (!id) throw new Error('Missing seeded ' + kind);
      const saved = await client.request(householdAction(kind, id));
      if (!saved.ok) throw new Error(saved.error.kind);
      try {
        if (kind === 'tasks') {
          const open = await client.request(getTasks());
          expect(open.ok && open.value.every((t) => t.id !== id)).toBe(true);
        } else if (kind === 'chores') {
          const after = await client.request(getChores());
          expect(
            after.ok && after.value.find((c) => c.chore_id === id)?.last_tracked_time,
          ).toBeTruthy();
        } else {
          const after = await client.request(getBatteries());
          expect(
            after.ok && after.value.find((c) => c.battery_id === id)?.last_tracked_time,
          ).toBeTruthy();
        }
      } finally {
        expect((await client.request(householdAction(kind, saved.value?.id ?? id, true))).ok).toBe(
          true,
        );
      }
    });
  }
});
