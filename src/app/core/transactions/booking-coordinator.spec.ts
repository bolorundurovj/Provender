import consumeFixture from '../../../../test/fixtures/grocy/4.7.1/booking-consume.json';
import insufficient from '../../../../test/fixtures/grocy/4.7.1/booking-consume-insufficient.json';
import restricted from '../../../../test/fixtures/grocy/4.7.1/restricted-consume.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import undoAgain from '../../../../test/fixtures/grocy/4.7.1/transaction-undo-again.json';
import undoOk from '../../../../test/fixtures/grocy/4.7.1/transaction-undo.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { ApiClient } from '../../api/core/api-client';
import { bookingCommand } from '../../api/grocy/bookings';
import { type HttpOutcome } from '../../platform/http/http-port';
import { type BookingChange, BookingCoordinator } from './booking-coordinator';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

const detailsWith = (amount: number): HttpOutcome =>
  json({ ...details.response.body, stock_amount: amount });

const consumeRows = consumeFixture.response.body;
const baselineLog = recordedOutcome(stockLog);
const consume = () => ({
  command: bookingCommand('consume', 3, { amount: 1 }),
  label: 'Consume 1 Pot of Greek yoghurt',
});

describe('BookingCoordinator', () => {
  let http: FakeHttpPort;
  let coordinator: BookingCoordinator;
  let changes: BookingChange[];

  beforeEach(() => {
    http = new FakeHttpPort();
    coordinator = new BookingCoordinator(
      new ApiClient(http, {
        current: () =>
          Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
      }),
    );
    changes = [];
    coordinator.onChange((change) => changes.push(change));
  });

  it('refreshes the product, books and is saved only after Grocy confirms', async () => {
    http.respond(detailsWith(2), baselineLog, recordedOutcome(consumeFixture));
    const pending = coordinator.book({ ...consume(), expectedAmount: 2 });
    expect(coordinator.pending()).toHaveLength(1);
    const outcome = await pending;
    expect(outcome).toMatchObject({ status: 'saved', result: { transactionId: '6b1d3796426af' } });
    expect(http.requests.map((request) => request.url)).toEqual([
      '/api/stock/products/3',
      '/api/objects/stock_log?order=id%3Adesc&limit=1&offset=0&query%5B%5D=product_id%3D3',
      '/api/stock/products/3/consume',
    ]);
    expect(coordinator.bookings()[0]?.state.status).toBe('saved');
    expect(coordinator.pending()).toHaveLength(0);
    expect(changes).toEqual([{ productId: 3, action: 'consume' }]);
  });

  it('stops with a conflict when the amount changed on another device', async () => {
    http.respond(detailsWith(4), baselineLog);
    const outcome = await coordinator.book({ ...consume(), expectedAmount: 1 });
    expect(outcome).toEqual({ status: 'conflict', expected: 1, actual: 4 });
    expect(http.requests).toHaveLength(2);
    expect(coordinator.needsAttention()).toHaveLength(1);
    expect(changes).toEqual([]);
  });

  it('books again against the new amount after a conflict, replacing the tracked entry', async () => {
    http.respond(detailsWith(4), baselineLog);
    const conflict = await coordinator.book({ ...consume(), expectedAmount: 1 });
    const id = coordinator.bookings()[0]?.id ?? 0;
    expect(conflict.status).toBe('conflict');
    http.respond(detailsWith(4), baselineLog, recordedOutcome(consumeFixture));
    expect(await coordinator.retry(id, 4)).toMatchObject({ status: 'saved' });
    expect(coordinator.bookings().map((booking) => booking.state.status)).toEqual(['saved']);
    expect(coordinator.bookings()[0]?.request.expectedAmount).toBe(4);
  });

  it('retries a failed booking with its original request and ignores other entries', async () => {
    http.respond(detailsWith(2), baselineLog, recordedOutcome(restricted));
    await coordinator.book({ ...consume(), expectedAmount: 2 });
    const id = coordinator.bookings()[0]?.id ?? 0;
    http.respond(detailsWith(2), baselineLog, recordedOutcome(consumeFixture));
    expect(await coordinator.retry(id)).toMatchObject({ status: 'saved' });
    const saved = coordinator.bookings()[0];
    expect(saved?.request.expectedAmount).toBe(2);
    expect(await coordinator.retry(saved?.id ?? 0)).toBeNull();
    expect(await coordinator.retry(999)).toBeNull();
  });

  it('marks a booking slow after 8 seconds and cancels it, then checks the stock log', async () => {
    vi.useFakeTimers();
    let release: (outcome: HttpOutcome) => void = () => undefined;
    http.respond(
      detailsWith(2),
      baselineLog,
      new Promise<HttpOutcome>((resolve) => {
        release = resolve;
      }),
      baselineLog,
    );
    const pending = coordinator.book(consume());
    await vi.advanceTimersByTimeAsync(0);
    expect(coordinator.slow()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(coordinator.slow().map((booking) => booking.request.label)).toEqual([
      'Consume 1 Pot of Greek yoghurt',
    ]);
    const signal = http.requests[2]?.signal;
    signal?.addEventListener('abort', () => {
      release({ kind: 'cancelled' });
    });
    coordinator.cancel(coordinator.slow()[0]?.id ?? 0);
    expect(signal?.aborted).toBe(true);
    const outcome = await pending;
    expect(['failed', 'uncertain']).toContain(outcome.status);
    expect(coordinator.slow()).toHaveLength(0);
    coordinator.cancel(999);
    vi.useRealTimers();
  });

  it('books once when the same action is submitted twice while in flight', async () => {
    let release: (outcome: HttpOutcome) => void = () => undefined;
    http.respond(
      detailsWith(2),
      baselineLog,
      new Promise<HttpOutcome>((resolve) => {
        release = resolve;
      }),
    );
    const first = coordinator.book(consume());
    await vi.waitFor(() => {
      expect(http.requests).toHaveLength(3);
    });
    expect(coordinator.isInFlight(consume().command)).toBe(true);
    expect(await coordinator.book(consume())).toEqual({ status: 'duplicate' });
    release(recordedOutcome(consumeFixture));
    expect((await first).status).toBe('saved');
    expect(http.requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    expect(coordinator.isInFlight(consume().command)).toBe(false);
  });

  it('reports insufficient stock with the available amount and offers no retry', async () => {
    http.respond(detailsWith(2), baselineLog, recordedOutcome(insufficient), detailsWith(2));
    expect(await coordinator.book(consume())).toMatchObject({
      status: 'failed',
      retryable: false,
      error: { kind: 'InsufficientStock', available: 2 },
    });
  });

  it('treats a definite rejection as failed without retry', async () => {
    http.respond(detailsWith(2), baselineLog, recordedOutcome(restricted));
    expect(await coordinator.book(consume())).toMatchObject({
      status: 'failed',
      retryable: false,
      error: { kind: 'Forbidden', permission: 'STOCK_CONSUME' },
    });
  });

  it('fails before sending when the product cannot be read', async () => {
    http.respond({ kind: 'network' }, baselineLog);
    expect(await coordinator.book(consume())).toMatchObject({ status: 'failed', retryable: true });
    http.respond(recordedOutcome(restricted), baselineLog);
    expect(await coordinator.book(consume())).toMatchObject({ status: 'failed', retryable: false });
    expect(http.requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('reconciles a timed-out booking that Grocy did record, without sending again', async () => {
    http.respond(detailsWith(2), baselineLog, { kind: 'timeout' }, json(consumeRows));
    const outcome = await coordinator.book(consume());
    expect(outcome).toMatchObject({ status: 'saved', result: { transactionId: '6b1d3796426af' } });
    expect(http.requests.filter((request) => request.method === 'POST')).toHaveLength(1);
    expect(changes).toHaveLength(1);
  });

  it('offers a retry when the stock log shows the booking was not recorded', async () => {
    http.respond(detailsWith(2), baselineLog, { kind: 'network' }, json(stockLog.response.body));
    expect(await coordinator.book(consume())).toMatchObject({
      status: 'failed',
      retryable: true,
      error: { kind: 'Network' },
    });
  });

  it('ignores undone and older log rows when reconciling', async () => {
    const undone = consumeRows.map((row) => ({ ...row, undone: 1 }));
    http.respond(detailsWith(2), baselineLog, { kind: 'cancelled' }, json(undone));
    expect(await coordinator.book(consume())).toMatchObject({ status: 'failed', retryable: true });
  });

  it('is uncertain when the stock log cannot confirm either way', async () => {
    http.respond(detailsWith(2), { kind: 'network' }, { kind: 'timeout' });
    expect(await coordinator.book(consume())).toMatchObject({
      status: 'uncertain',
      error: { kind: 'Timeout' },
    });
    http.respond(detailsWith(2), baselineLog, { kind: 'timeout' }, { kind: 'network' });
    expect((await coordinator.book(consume())).status).toBe('uncertain');
  });

  it('reconciles against an empty history', async () => {
    http.respond(detailsWith(2), json([]), { kind: 'timeout' }, json(consumeRows));
    expect((await coordinator.book(consume())).status).toBe('saved');
  });

  it('undoes a saved booking and reports undo failures without changing the row', async () => {
    http.respond(detailsWith(2), baselineLog, recordedOutcome(consumeFixture));
    await coordinator.book(consume());
    const id = coordinator.bookings()[0]?.id ?? 0;
    http.respond(recordedOutcome(undoAgain));
    expect(await coordinator.undo(id)).toMatchObject({
      ok: false,
      error: { kind: 'Validation', message: 'This transaction was not found or already undone' },
    });
    expect(coordinator.bookings()[0]?.state.status).toBe('saved');
    http.respond(recordedOutcome(undoOk));
    expect(await coordinator.undo(id)).toEqual({ ok: true });
    expect(http.lastRequest.url).toBe('/api/stock/transactions/6b1d3796426af/undo');
    expect(coordinator.bookings()[0]?.state.status).toBe('undone');
    expect(changes.at(-1)).toEqual({ productId: 3, action: 'undo' });
    expect(await coordinator.undo(id)).toMatchObject({ ok: false });
    expect(await coordinator.undo(999)).toMatchObject({ ok: false });
  });

  it('undoes a journal transaction and marks a tracked booking undone', async () => {
    http.respond(detailsWith(2), baselineLog, recordedOutcome(consumeFixture));
    await coordinator.book(consume());
    http.respond(recordedOutcome(undoAgain));
    expect(await coordinator.undoTransaction('unknown', 3)).toMatchObject({ ok: false });
    http.respond(recordedOutcome(undoOk), recordedOutcome(undoOk));
    expect(await coordinator.undoTransaction('6b1d3796426af', 3)).toEqual({ ok: true });
    expect(coordinator.bookings()[0]?.state.status).toBe('undone');
    expect(await coordinator.undoTransaction('from-the-journal', 5)).toEqual({ ok: true });
    expect(changes.slice(-2)).toEqual([
      { productId: 3, action: 'undo' },
      { productId: 5, action: 'undo' },
    ]);
  });

  it('dismisses tracked bookings and stops notifying removed listeners', async () => {
    const stop = coordinator.onChange(() => {
      throw new Error('should not be called');
    });
    stop();
    http.respond(detailsWith(2), baselineLog, recordedOutcome(consumeFixture));
    await coordinator.book(consume());
    coordinator.dismiss(coordinator.bookings()[0]?.id ?? 0);
    expect(coordinator.bookings()).toEqual([]);
  });
});
