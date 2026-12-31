import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import * as v from 'valibot';
import openFixture from '../../../../test/fixtures/grocy/4.7.1/booking-open.json';
import openInsufficient from '../../../../test/fixtures/grocy/4.7.1/booking-open-insufficient.json';
import consumeFixture from '../../../../test/fixtures/grocy/4.7.1/booking-consume.json';
import insufficient from '../../../../test/fixtures/grocy/4.7.1/booking-consume-insufficient.json';
import restricted from '../../../../test/fixtures/grocy/4.7.1/restricted-consume.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import undoAgain from '../../../../test/fixtures/grocy/4.7.1/transaction-undo-again.json';
import undoOk from '../../../../test/fixtures/grocy/4.7.1/transaction-undo.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { getStock } from '../../api/grocy/stock';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { Connectivity } from '../connectivity/connectivity.service';
import { type Notification, NOTIFIER } from '../notifications/notifier';
import { type BookingState } from '../transactions/booking-coordinator';
import { BookingConflicts } from '../transactions/booking-conflicts';
import { EMPTY_REASON, OFFLINE_REASON, QuickActions } from './quick-actions';
import { StockStore } from './stock.store';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});
const items = v.parse(getStock().schema, stockFixture.response.body);
const yoghurt = items.find((item) => item.productId === 3);
if (!yoghurt) throw new Error('Fixture is missing Greek yoghurt');
const detailsWith = (amount: number): HttpOutcome =>
  json({ ...details.response.body, stock_amount: amount });

describe('QuickActions', () => {
  let http: FakeHttpPort;
  let notifications: Notification[];
  let online: ReturnType<typeof signal<boolean>>;
  let actions: QuickActions;

  beforeEach(() => {
    http = new FakeHttpPort();
    notifications = [];
    online = signal(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: HTTP_PORT, useValue: http },
        { provide: NOTIFIER, useValue: { show: (n: Notification) => notifications.push(n) } },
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
    TestBed.inject(StockStore).restore({
      items,
      volatile: null,
      groups: [],
      locations: [],
      units: [[4, { name: 'Pot', namePlural: 'Pots' }]],
      dueSoonDays: 5,
      savedAt: new Date().toISOString(),
    });
    actions = TestBed.inject(QuickActions);
  });

  const booked = (): HttpOutcome[] => [detailsWith(2), recordedOutcome(stockLog)];

  it('consumes the quick consume amount and offers Undo in the snackbar', async () => {
    http.respond(...booked(), recordedOutcome(consumeFixture), detailsWith(1), json({}));
    const outcome = await actions.consumeOne(yoghurt);
    expect(outcome?.status).toBe('saved');
    expect(http.requests[2]?.body).toEqual({ type: 'json', value: { amount: 1, spoiled: false } });
    expect(notifications[0]?.message).toBe('Removed 1 Pot of Greek yoghurt from stock');
    http.respond(recordedOutcome(undoOk), detailsWith(2), json({}));
    notifications[0]?.undo?.();
    await vi.waitFor(() => {
      expect(http.requests.some((r) => r.url.endsWith('/undo'))).toBe(true);
    });
  });

  it('reports an undo that Grocy refuses', async () => {
    http.respond(...booked(), recordedOutcome(consumeFixture), detailsWith(1), json({}));
    await actions.consumeOne(yoghurt);
    http.respond(recordedOutcome(undoAgain));
    notifications[0]?.undo?.();
    await vi.waitFor(() => {
      expect(notifications.at(-1)?.message).toBe(
        'Undo failed: This transaction was not found or already undone',
      );
    });
  });

  it('marks spoiled consumption', async () => {
    http.respond(...booked(), recordedOutcome(consumeFixture), detailsWith(1), json({}));
    await actions.consumeOne(yoghurt, { spoiled: true });
    expect(http.requests[2]?.body).toEqual({ type: 'json', value: { amount: 1, spoiled: true } });
    expect(notifications[0]?.message).toBe('Removed 1 Pot of Greek yoghurt from stock (spoiled)');
  });

  it('consumes one stock entry by its stock id', async () => {
    http.respond(...booked(), recordedOutcome(consumeFixture), detailsWith(0), json({}));
    await actions.consumeEntry(yoghurt, {
      id: 3,
      stockId: '6b1d3708d3ca5',
      productId: 3,
      amount: 2,
      open: false,
      openedDate: null,
      dueDate: '2026-12-14',
      purchasedDate: '2026-12-12',
      locationId: 2,
      shoppingLocationId: 1,
      price: 1.5,
      note: null,
    });
    expect(http.requests[2]?.body).toEqual({
      type: 'json',
      value: { amount: 2, spoiled: false, stock_entry_id: '6b1d3708d3ca5' },
    });
    expect(notifications[0]?.message).toBe('Removed 2 Pots of Greek yoghurt from stock');
  });

  it('consumes the whole stock amount as spoiled', async () => {
    http.respond(...booked(), recordedOutcome(consumeFixture), detailsWith(0), json({}));
    await actions.consumeAll(yoghurt, { spoiled: true });
    expect(http.requests[2]?.body).toEqual({ type: 'json', value: { amount: 2, spoiled: true } });
    expect(notifications[0]?.message).toBe('Removed 2 Pots of Greek yoghurt from stock (spoiled)');
  });

  it('is disabled offline and when nothing is in stock, without sending anything', async () => {
    online.set(false);
    expect(actions.consumeAvailability(yoghurt)).toEqual({
      enabled: false,
      reason: OFFLINE_REASON,
    });
    expect(await actions.consumeOne(yoghurt)).toBeNull();
    online.set(true);
    const empty = { ...yoghurt, amount: 0 };
    expect(actions.consumeAvailability(empty)).toEqual({ enabled: false, reason: EMPTY_REASON });
    expect(actions.consumeAvailability(yoghurt)).toEqual({ enabled: true });
    expect(http.requests).toHaveLength(0);
  });

  it('books once when tapped twice while the first booking is in flight', async () => {
    let release: (outcome: HttpOutcome) => void = () => undefined;
    http.respond(
      ...booked(),
      new Promise<HttpOutcome>((resolve) => {
        release = resolve;
      }),
      detailsWith(1),
      json({}),
    );
    const first = actions.consumeOne(yoghurt);
    await vi.waitFor(() => {
      expect(http.requests).toHaveLength(3);
    });
    expect(await actions.consumeOne(yoghurt)).toBeNull();
    release(recordedOutcome(consumeFixture));
    await first;
    expect(http.requests.filter((r) => r.method === 'POST')).toHaveLength(1);
    expect(notifications).toHaveLength(1);
  });

  it('explains a change made on another device', async () => {
    http.respond(detailsWith(4), recordedOutcome(stockLog), detailsWith(4), json({}));
    expect((await actions.consumeOne(yoghurt))?.status).toBe('conflict');
    expect(notifications[0]?.message).toBe(
      'Greek yoghurt was changed on another device. Nothing was booked.',
    );
  });

  it('asks how to resolve a change made on another device and books again when confirmed', async () => {
    const conflicts = TestBed.inject(BookingConflicts);
    vi.spyOn(conflicts, 'canAsk', 'get').mockReturnValue(true);
    const saved = {
      status: 'saved',
      result: { transactionId: 'abc', rows: [] },
    } as unknown as BookingState;
    const resolve = vi.spyOn(conflicts, 'resolve').mockResolvedValue(saved);
    http.respond(detailsWith(4), recordedOutcome(stockLog), detailsWith(4), json({}));
    expect((await actions.consumeOne(yoghurt))?.status).toBe('conflict');
    await vi.waitFor(() => {
      expect(notifications.at(-1)?.message).toBe('Removed 1 Pot of Greek yoghurt from stock');
    });
    expect(resolve).toHaveBeenCalledWith(
      { status: 'conflict', expected: 2, actual: 4 },
      { name: 'Greek yoghurt', label: 'Consume 1', shown: '2 Pots' },
    );
  });

  it('shows a refused consume as a failed row that can be retried or discarded', async () => {
    http.respond(...booked(), recordedOutcome(restricted));
    await actions.consumeOne(yoghurt);
    const failed = actions.failed().get(3);
    expect(failed?.request.label).toBe('Consume 1');
    http.respond(...booked(), recordedOutcome(consumeFixture), detailsWith(1), json({}));
    if (failed) await actions.retry(yoghurt, failed);
    expect(notifications.at(-1)?.message).toBe('Removed 1 Pot of Greek yoghurt from stock');
    expect(actions.failed().size).toBe(0);
    http.respond(...booked(), recordedOutcome(restricted));
    await actions.consumeOne(yoghurt);
    const again = actions.failed().get(3);
    if (again) actions.discard(again);
    expect(actions.failed().size).toBe(0);
  });

  it('states how much is in stock when there is not enough', async () => {
    http.respond(
      ...booked(),
      recordedOutcome(insufficient),
      detailsWith(0),
      detailsWith(0),
      json({}),
    );
    await actions.consumeOne(yoghurt);
    expect(notifications[0]?.message).toBe('Only 0 Pots of Greek yoghurt in stock');
  });

  it('says a rejected booking was not saved', async () => {
    http.respond(...booked(), recordedOutcome(restricted));
    await actions.consumeOne(yoghurt);
    expect(notifications[0]?.message).toBe('Greek yoghurt: “Consume 1” was not saved');
  });

  it('asks the user to check when Grocy did not confirm', async () => {
    http.respond(detailsWith(2), { kind: 'network' }, { kind: 'timeout' });
    expect((await actions.consumeOne(yoghurt))?.status).toBe('uncertain');
    expect(notifications[0]?.message).toContain('Grocy did not confirm “Consume 1”');
  });

  it('marks the quick open amount as opened with Undo', async () => {
    http.respond(...booked(), recordedOutcome(openFixture), detailsWith(2), json({}));
    expect((await actions.openOne(yoghurt))?.status).toBe('saved');
    expect(http.requests[2]?.url).toBe('/api/stock/products/3/open');
    expect(notifications[0]?.message).toBe('Marked 1 Pot of Greek yoghurt as opened');
    http.respond(recordedOutcome(undoOk), detailsWith(2), json({}));
    notifications[0]?.undo?.();
    await vi.waitFor(() => {
      expect(http.requests.some((r) => r.url.endsWith('/undo'))).toBe(true);
    });
  });

  it('is unavailable when nothing unopened is left or offline', async () => {
    const allOpen = { ...yoghurt, amountOpened: 2 };
    expect(actions.openAvailability(allOpen)).toEqual({
      enabled: false,
      reason: 'No unopened Greek yoghurt in stock',
    });
    expect(await actions.openOne(allOpen)).toBeNull();
    online.set(false);
    expect(actions.openAvailability(yoghurt)).toEqual({ enabled: false, reason: OFFLINE_REASON });
    expect(actions.openAvailability(yoghurt).enabled).toBe(false);
    online.set(true);
    expect(actions.openAvailability(yoghurt)).toEqual({ enabled: true });
  });

  it('explains open failures with the open label', async () => {
    http.respond(
      ...booked(),
      recordedOutcome(openInsufficient),
      detailsWith(0),
      detailsWith(0),
      json({}),
    );
    await actions.openOne(yoghurt);
    expect(notifications.at(-1)?.message).toBe('No unopened Greek yoghurt in stock');
    http.respond(...booked(), recordedOutcome(restricted));
    await actions.openOne(yoghurt);
    expect(notifications.at(-1)?.message).toBe('Greek yoghurt: “Mark 1 as opened” was not saved');
  });

  it('ignores a second open tap while the first is in flight', async () => {
    let release: (outcome: HttpOutcome) => void = () => undefined;
    http.respond(
      ...booked(),
      new Promise<HttpOutcome>((resolve) => {
        release = resolve;
      }),
      detailsWith(2),
      json({}),
    );
    const first = actions.openOne(yoghurt);
    await vi.waitFor(() => {
      expect(http.requests).toHaveLength(3);
    });
    expect(await actions.openOne(yoghurt)).toBeNull();
    release(recordedOutcome(openFixture));
    await first;
  });
});
