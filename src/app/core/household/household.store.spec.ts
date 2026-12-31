import f0 from '../../../../test/fixtures/grocy/4.7.1/chores.json';
import f1 from '../../../../test/fixtures/grocy/4.7.1/objects-chores.json';
import f2 from '../../../../test/fixtures/grocy/4.7.1/tasks.json';
import f3 from '../../../../test/fixtures/grocy/4.7.1/batteries.json';
import f4 from '../../../../test/fixtures/grocy/4.7.1/chores-execute.json';
import f5 from '../../../../test/fixtures/grocy/4.7.1/chores-after.json';
import f6 from '../../../../test/fixtures/grocy/4.7.1/chores-undo.json';
import f7 from '../../../../test/fixtures/grocy/4.7.1/tasks-complete.json';
import f8 from '../../../../test/fixtures/grocy/4.7.1/tasks-after.json';
import f9 from '../../../../test/fixtures/grocy/4.7.1/tasks-undo.json';
import f10 from '../../../../test/fixtures/grocy/4.7.1/batteries-charge.json';
import f11 from '../../../../test/fixtures/grocy/4.7.1/batteries-after.json';
import f12 from '../../../../test/fixtures/grocy/4.7.1/batteries-undo.json';
import created from '../../../../test/fixtures/grocy/4.7.1/object-create.json';
import updated from '../../../../test/fixtures/grocy/4.7.1/object-update.json';
import deleted from '../../../../test/fixtures/grocy/4.7.1/object-delete.json';
import usersList from '../../../../test/fixtures/grocy/4.7.1/users-list.json';
import currentUser from '../../../../test/fixtures/grocy/4.7.1/user.json';
import restrictedUsers from '../../../../test/fixtures/grocy/4.7.1/restricted-users-list.json';
import taskCategories from '../../../../test/fixtures/grocy/4.7.1/objects-task_categories.json';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { CLOCK } from '../clock/clock';
import { StockStore } from '../stock/stock.store';
import { NOTIFIER, type Notification } from '../notifications/notifier';
import { HouseholdStore, taskSummary } from './household.store';

function setup() {
  const http = new FakeHttpPort();
  const messages: Notification[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: NOTIFIER, useValue: { show: (message: Notification) => messages.push(message) } },
      { provide: StockStore, useValue: { refresh: vi.fn() } },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 14, 12) },
      { provide: HTTP_PORT, useValue: http },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  return { http, messages, store: TestBed.inject(HouseholdStore) };
}

describe('Household', () => {
  it('puts a task category before the date and assignee, omitting missing values', () => {
    expect(taskSummary('Home', 'Due today', 'Sam')).toBe('Home \u00b7 Due today \u00b7 Sam');
    expect(taskSummary(undefined, 'No due date', undefined)).toBe('No due date');
  });

  it('marks a task with no assignee as Unassigned', async () => {
    const { http, store } = setup();
    http.respond(recordedOutcome(f2));
    await store.load('tasks');
    expect(store.tasks().map((row) => row.meta)).toEqual([
      'due Mon 14 Dec · Unassigned',
      'no due date · Unassigned',
    ]);
  });

  for (const [kind, list, after, action, undo] of [
    ['chores', [f0, f1], [f5, f1], f4, f6],
    ['tasks', [f2], [f8], f7, f9],
    ['batteries', [f3], [f11], f10, f12],
  ] as const) {
    it('refreshes ' + kind + ' after confirmation and undo', async () => {
      const { http, messages, store } = setup();
      http.respond(...[...list, action, ...after, undo, ...list].map(recordedOutcome));
      await store.load(kind);
      const row = store[kind]().find((r) => r.id === (kind === 'tasks' ? 1 : 2));
      if (!row) throw new Error('Missing fixture');
      if (kind === 'chores') {
        expect(store.due()).toHaveLength(1);
        expect(row.period).toBe('Every 2 days');
      }
      await Promise.all([store.track(kind, row), store.track(kind, row)]);
      expect(http.requests.filter((r) => r.method === 'POST')).toHaveLength(1);
      expect(store[kind]().find((r) => r.id === row.id)).not.toEqual(row);
      messages[0]?.undo?.();
      await vi.waitFor(() => {
        expect(store.busy()).toBe(false);
        expect(messages[1]?.message).toContain('Undone');
      });
      expect(http.requests.filter((r) => r.method === 'POST')[1]?.url).toBe(undo.request.path);
      expect(store[kind]()).toContainEqual(row);
      store.reset();
      expect(store[kind]()).toEqual([]);
    });
  }

  it('reports unavailable lists and failed changes without success notifications', async () => {
    const { http, store, messages } = setup();
    http.respond(
      { kind: 'network' },
      recordedOutcome(f1),
      recordedOutcome(f2),
      { kind: 'timeout' },
      recordedOutcome(f2),
    );
    await store.load('chores');
    expect(store.error().chores).toBe(true);
    await store.load('tasks');
    const task = store.tasks()[0];
    if (!task) throw new Error('Missing fixture');
    await store.track('tasks', task);
    expect(messages[0]?.undo).toBeUndefined();
    expect(store.tasks()).toContainEqual(task);
  });

  it('loads users and task categories for editors and falls back for restricted users', async () => {
    const { http, store } = setup();
    http.respond(recordedOutcome(usersList), recordedOutcome(taskCategories));
    await store.loadEditorData('tasks');
    expect(store.users().length).toBeGreaterThan(0);

    http.respond(recordedOutcome(restrictedUsers), recordedOutcome(currentUser));
    await store.loadEditorData('chores');
    expect(store.users()).toHaveLength(1);

    http.respond(recordedOutcome(created));
    const cat = await store.createTaskCategory('Errands');
    expect(cat?.name).toBe('Errands');
    expect(store.taskCategories().some((c) => c.name === 'Errands')).toBe(true);

    http.respond({ kind: 'network' });
    expect(await store.createTaskCategory('Failed')).toBeNull();
    expect(await store.createTaskCategory('   ')).toBeNull();
  });

  it('creates, updates and deletes tasks, chores and batteries via Grocy objects API', async () => {
    const { http, store, messages } = setup();
    http.respond(
      recordedOutcome(created),
      recordedOutcome(f2),
      recordedOutcome(updated),
      recordedOutcome(f2),
      recordedOutcome(deleted),
      recordedOutcome(f8),
      recordedOutcome(created),
      recordedOutcome(f0),
      recordedOutcome(f1),
      recordedOutcome(updated),
      recordedOutcome(f0),
      recordedOutcome(f1),
      recordedOutcome(deleted),
      recordedOutcome(f0),
      recordedOutcome(f1),
      recordedOutcome(created),
      recordedOutcome(f3),
      recordedOutcome(updated),
      recordedOutcome(f3),
      recordedOutcome(deleted),
      recordedOutcome(f3),
    );

    expect(
      await store.saveTask(null, {
        name: 'Buy stamps',
        description: 'First class',
        due_date: '2026-12-16',
        category_id: 2,
        assigned_to_user_id: 1,
      }),
    ).toBeNull();
    expect(
      await store.saveTask(1, {
        name: 'Pick up recycling bags',
        description: null,
        due_date: null,
        category_id: null,
        assigned_to_user_id: null,
      }),
    ).toBeNull();
    const taskRow = store.tasks()[0];
    if (!taskRow) throw new Error('Missing task');
    expect(await store.remove('tasks', taskRow)).toBeNull();

    expect(
      await store.saveChore(null, {
        name: 'Take bins out',
        description: null,
        period_type: 'weekly',
        period_interval: 1,
        rollover: 1,
        track_date_only: 1,
        assignment_type: 'who-least-did-first',
        assignment_config: '1,2',
      }),
    ).toBeNull();
    expect(
      await store.saveChore(1, {
        name: 'Clean the fridge',
        description: 'Wipe shelves',
        period_type: 'monthly',
        period_interval: 1,
        rollover: 0,
        track_date_only: 0,
        assignment_type: 'no-assignment',
        assignment_config: null,
      }),
    ).toBeNull();
    const choreRow = store.chores()[0];
    if (!choreRow) throw new Error('Missing chore');
    expect(await store.remove('chores', choreRow)).toBeNull();

    expect(
      await store.saveBattery(null, {
        name: 'Doorbell',
        description: 'AA rechargeable',
        used_in: 'Front porch',
        charge_interval_days: 60,
      }),
    ).toBeNull();
    expect(
      await store.saveBattery(1, {
        name: 'Kitchen scale',
        description: null,
        used_in: 'Counter',
        charge_interval_days: 30,
      }),
    ).toBeNull();
    const batteryRow = store.batteries()[0];
    if (!batteryRow) throw new Error('Missing battery');
    expect(await store.remove('batteries', batteryRow)).toBeNull();

    expect(messages.map((m) => m.message)).toContain('Buy stamps added');
    expect(messages.map((m) => m.message)).toContain('Take bins out added');
    expect(messages.map((m) => m.message)).toContain('Doorbell added');
    expect(http.requests.filter((r) => r.method === 'DELETE')).toHaveLength(3);
  });

  it('returns an error message when save or delete fails', async () => {
    const { http, store } = setup();
    http.respond({ kind: 'network' }, { kind: 'network' });
    expect(
      await store.saveTask(null, {
        name: 'Broken',
        description: null,
        due_date: null,
        category_id: null,
        assigned_to_user_id: null,
      }),
    ).toBeTruthy();
    expect(
      await store.remove('tasks', {
        id: 1,
        name: 'Broken',
        due: null,
        when: 'Not scheduled',
        meta: '',
        overdue: false,
      }),
    ).toBeTruthy();
  });
});
