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
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { CLOCK } from '../clock/clock';
import { StockStore } from '../stock/stock.store';
import { NOTIFIER, type Notification } from '../notifications/notifier';
import { HouseholdStore } from './household.store';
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
});
