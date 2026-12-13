import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RoutedHttpPort } from '../../../testing/fixtures';
import { json } from '../../../testing/product-routes';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { Connectivity } from '../connectivity/connectivity.service';
import { type Notification, NOTIFIER } from '../notifications/notifier';
import { ShoppingListActions } from './shopping-list-actions';

const refused: HttpOutcome = {
  kind: 'response',
  response: {
    status: 400,
    contentType: 'application/json',
    body: JSON.stringify({ error_message: 'Refused' }),
  },
};

function setup(create: () => HttpOutcome, remove: () => HttpOutcome = () => json(null)) {
  const notices: Notification[] = [];
  const online = signal(true);
  const http = new RoutedHttpPort([
    [/POST .*objects\/shopping_list$/, create],
    [/DELETE .*objects\/shopping_list\/9$/, remove],
  ]);
  TestBed.configureTestingModule({
    providers: [
      { provide: HTTP_PORT, useValue: http },
      { provide: NOTIFIER, useValue: { show: (n: Notification) => notices.push(n) } },
      { provide: Connectivity, useValue: { online } },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  return { http, notices, online, actions: TestBed.inject(ShoppingListActions) };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

describe('ShoppingListActions notes', () => {
  it('adds a note to the default list and removes it again on Undo', async () => {
    const { actions, http, notices } = setup(() => json({ created_object_id: '9' }));
    expect(await actions.addNoteWithUndo('tahini')).toBe(true);
    const body = http.requests[0]?.body;
    expect(body?.type === 'json' ? body.value : null).toEqual({
      note: 'tahini',
      amount: 1,
      shopping_list_id: 1,
    });
    expect(notices[0]?.message).toBe('Added “tahini” to the shopping list');
    notices[0]?.undo?.();
    await settle();
    expect(http.requests.at(-1)?.method).toBe('DELETE');
  });

  it('reports a refused note and a failed undo', async () => {
    const first = setup(() => refused);
    expect(await first.actions.addNoteWithUndo('tahini')).toBe(false);
    expect(first.notices[0]?.message).toBe('“tahini” was not added to the shopping list: Refused');
    TestBed.resetTestingModule();
    const second = setup(
      () => json({ created_object_id: '9' }),
      () => refused,
    );
    await second.actions.addNoteWithUndo('tahini');
    second.notices[0]?.undo?.();
    await settle();
    expect(second.notices.at(-1)?.message).toBe('Undo failed: Refused');
  });

  it('does nothing offline', async () => {
    const { actions, http, online } = setup(() => json({ created_object_id: '9' }));
    online.set(false);
    expect(await actions.addNoteWithUndo('tahini')).toBe(false);
    expect(http.requests).toHaveLength(0);
  });
});
