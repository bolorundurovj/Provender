import { provideRouter, Router } from '@angular/router';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import entries from '../../../../test/fixtures/grocy/4.7.1/stock-product-entries.json';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import * as v from 'valibot';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import known from '../../../../test/fixtures/grocy/4.7.1/stock-by-barcode.json';
import unknown from '../../../../test/fixtures/grocy/4.7.1/stock-by-barcode-unknown.json';
import purchase from '../../../../test/fixtures/grocy/4.7.1/booking-add.json';
import { bookingResultSchema } from '../../api/grocy/bookings';
import { NEVER_DUE_DATE } from '../../api/grocy/stock.models';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { NOTIFIER, type Notification } from '../../core/notifications/notifier';
import { ShoppingListActions } from '../../core/shopping/shopping-list-actions';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { ScanSession } from './scan-session';

const code = '4008452011004';
function setup() {
  const http = new FakeHttpPort();
  const tx = {
    book: vi.fn<TransactionCoordinator['book']>(),
    undoTransaction: vi.fn<TransactionCoordinator['undoTransaction']>(),
  };
  const list = { add: vi.fn(), remove: vi.fn() };
  const messages: Notification[] = [];
  let time = new Date(2026, 11, 14).getTime();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ScanSession,
      { provide: CLOCK, useValue: () => new Date(time) },
      { provide: HTTP_PORT, useValue: http },
      { provide: NOTIFIER, useValue: { show: (msg: Notification) => messages.push(msg) } },
      { provide: ShoppingListActions, useValue: list },
      { provide: TransactionCoordinator, useValue: tx },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  return {
    s: TestBed.inject(ScanSession),
    tx,
    http,
    list,
    messages,
    advance: () => {
      time += 500;
    },
  };
}
describe('Grocy scanner', () => {
  it('keeps Grocy stock labels distinct and refuses an unavailable entry', async () => {
    const { http, s, tx } = setup();
    s.reset('consume');
    http.respond(...[details, details, entries, details, entries].map(recordedOutcome));
    await s.scan('grcy:p:3');
    expect(s.pending()?.details.product.name).toBe('Greek yoghurt');
    await s.scan('grcy:p:3:6b1d3708d3ca5');
    expect(s.pending()?.amount).toBe(1);
    tx.book.mockResolvedValue({ status: 'duplicate' });
    await s.confirm();
    expect(tx.book.mock.calls[0]?.[0].command.request.body?.value).toMatchObject({
      stock_entry_id: '6b1d3708d3ca5',
    });
    await s.scan('grcy:p:3:missing');
    expect(s.pending()).toBeNull();
    expect(s.error()).toContain('Stock entry');
  });
  it('routes recipes, chores and batteries without a stock booking', async () => {
    const { http, s } = setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    for (const code of ['grcy:c:1', 'grcy:b:2', 'grcy:r:3', 'grcy:x:7', 'grcy:p:0'])
      await s.scan(code);
    expect(navigate.mock.calls).toEqual([
      [['/chores'], { queryParams: { scan: 1 } }],
      [['/batteries'], { queryParams: { scan: 2 } }],
      [['/recipes', 3]],
    ]);
    expect(http.requests).toHaveLength(0);
    expect(s.unknown()).toBe('');
  });
  it('debounces duplicate input and merges a deliberate re-scan before booking', async () => {
    const { s, http, advance, tx } = setup();
    http.respond(recordedOutcome(known), recordedOutcome(known));
    await s.scan(' ');
    s.adjust(1);
    await Promise.all([s.scan(code), s.scan(code)]);
    await s.scan(code);
    expect(http.requests).toHaveLength(1);
    advance();
    await s.scan(code);
    expect(s.pending()).toMatchObject({ repeated: true, amount: 2, due: '2026-12-21' });
    s.adjust(-4);
    expect(s.pending()?.amount).toBe(1);
    expect(tx.book).not.toHaveBeenCalled();
  });
  it('books an entered due date, keeps it on a re-scan and falls back to the product default', async () => {
    const { s, http, advance, tx } = setup();
    http.respond(recordedOutcome(known), recordedOutcome(known));
    s.setDue('2027-01-05');
    expect(s.pending()).toBeNull();
    await s.scan(code);
    s.setDue('2027-01-05');
    advance();
    await s.scan(code);
    expect(s.pending()).toMatchObject({ repeated: true, amount: 2, due: '2027-01-05' });
    s.setDue('');
    expect(s.pending()?.due).toBe('2026-12-21');
    s.setDue(NEVER_DUE_DATE);
    tx.book.mockResolvedValue({ status: 'duplicate' });
    await s.confirm();
    expect(tx.book.mock.calls[0]?.[0].command.request.body?.value).toMatchObject({
      amount: 2,
      best_before_date: NEVER_DUE_DATE,
    });
  });
  it('books the entered price and keeps a chosen store for the rest of the trip', async () => {
    const { s, http, advance, tx } = setup();
    http.respond(recordedOutcome(known), recordedOutcome(known), recordedOutcome(known));
    tx.book.mockResolvedValue({
      status: 'saved',
      result: v.parse(bookingResultSchema, purchase.response.body),
    });
    s.setPrice(2);
    s.setStore(5);
    await s.scan(code);
    expect(s.pending()).toMatchObject({ price: 1.5, storeId: 5 });
    s.setPrice(1.2);
    s.setStore(7);
    expect(await s.confirm()).toBe(true);
    expect(tx.book.mock.calls[0]?.[0].command.request.body?.value).toMatchObject({
      price: 1.2,
      shopping_location_id: 7,
    });
    advance();
    await s.scan(code);
    expect(s.pending()).toMatchObject({ price: 1.5, storeId: 7 });
    s.setPrice(null);
    s.setStore(null);
    expect(await s.confirm()).toBe(true);
    const body = tx.book.mock.calls[1]?.[0].command.request.body?.value;
    expect(body).not.toHaveProperty('price');
    expect(body).not.toHaveProperty('shopping_location_id');
    advance();
    await s.scan(code);
    expect(s.pending()?.storeId).toBeNull();
  });
  it('invalidates an in-flight result on mode change and distinguishes missing from offline', async () => {
    const { s, http, advance } = setup();
    http.respond(recordedOutcome(known), recordedOutcome(unknown), { kind: 'network' });
    const read = s.scan(code);
    s.reset('open');
    await read;
    expect(s.pending()).toBeNull();
    await s.scan('5201054017135');
    expect(s.unknown()).toBe('5201054017135');
    s.reset();
    advance();
    await s.scan(code);
    expect(s.unknown()).toBe('');
    expect(s.error()).toContain('look up');
    expect(await s.confirm()).toBe(false);
  });
  it.each(['purchase', 'consume', 'spoiled', 'open'] as const)(
    'confirms %s only once and guards both undo controls',
    async (mode) => {
      const { s, tx, http, messages } = setup();
      http.respond(recordedOutcome(known));
      s.reset(mode);
      await s.scan(code);
      tx.book.mockResolvedValue({
        status: 'saved',
        result: v.parse(bookingResultSchema, purchase.response.body),
      });
      tx.undoTransaction.mockResolvedValue({ ok: true });
      const booked = s.confirm();
      s.reset();
      await s.scan('x');
      expect(await s.confirm()).toBe(false);
      expect(await booked).toBe(true);
      expect(tx.book).toHaveBeenCalledTimes(1);
      expect(tx.book.mock.calls[0]?.[0]).toMatchObject({
        expectedAmount: 1,
        command: { productId: 1, action: mode === 'spoiled' ? 'consume' : mode },
      });
      expect(s.history()).toHaveLength(1);
      expect(s.history()[0]?.text).toBe(
        {
          purchase: 'Purchased 1 Pack of Milk',
          consume: 'Consumed 1 Pack of Milk',
          spoiled: 'Consumed 1 Pack of Milk (spoiled)',
          open: 'Opened 1 Pack of Milk',
        }[mode],
      );
      expect(s.history()[0]?.via).toBe(
        {
          purchase: 'Grocy · Purchase',
          consume: 'Grocy · Consume',
          spoiled: 'Grocy · Consume (spoiled)',
          open: 'Grocy · Mark as opened',
        }[mode],
      );
      messages[0]?.undo?.();
      messages[0]?.undo?.();
      await vi.waitFor(() => {
        expect(s.history()).toHaveLength(0);
      });
      messages[0]?.undo?.();
      expect(tx.undoTransaction).toHaveBeenCalledTimes(1);
    },
  );
  it('keeps unconfirmed list additions out of history and allows a failed undo to be retried', async () => {
    const { s, list, http } = setup();
    s.reset('list');
    http.respond(recordedOutcome(known));
    await s.scan(code);
    list.add.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
    expect(await s.confirm()).toBe(false);
    expect(s.history()).toHaveLength(0);
    expect(await s.confirm()).toBe(true);
    const entry = s.history()[0];
    if (!entry) throw new Error('Missing booking');
    list.remove.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await s.undo(entry);
    expect(s.history()).toHaveLength(1);
    await s.undo(entry);
    expect(s.history()).toHaveLength(0);
  });
  it('requires a new scan on conflict and never submits an inventory or information lookup', async () => {
    const { s, http, tx } = setup();
    http.respond(recordedOutcome(known));
    await s.scan(code);
    const p = s.pending();
    if (!p) throw new Error('Missing pending scan');
    s.pending.set({
      ...p,
      details: {
        ...p.details,
        lastPrice: null,
        defaultShoppingLocationId: null,
        product: { ...p.details.product, shoppingLocationId: null },
      },
    });
    tx.book
      .mockResolvedValueOnce({ status: 'duplicate' })
      .mockResolvedValueOnce({ status: 'conflict', expected: 1, actual: 2 });
    expect(await s.confirm()).toBe(false);
    expect(await s.confirm()).toBe(false);
    expect(s.pending()).toBeNull();
    expect(s.error()).toContain('changed');
    for (const mode of ['inventory', 'info'] as const) {
      s.reset(mode);
      s.pending.set(p);
      expect(await s.confirm()).toBe(false);
    }
    expect(tx.book).toHaveBeenCalledTimes(2);
  });
});
