import { TestBed } from '@angular/core/testing';
import consumeFixture from '../../../../test/fixtures/grocy/4.7.1/booking-consume.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { json } from '../../../testing/product-routes';
import { bookingCommand } from '../../api/grocy/bookings';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { type Confirmation, CONFIRMER } from '../notifications/confirmer';
import { type BookingState } from './booking-coordinator';
import { BookingConflicts } from './booking-conflicts';
import { TransactionCoordinator } from './transaction-coordinator';

const detailsWith = (amount: number): HttpOutcome =>
  json({ ...details.response.body, stock_amount: amount });

function setup(answer: boolean | null, log: HttpOutcome = recordedOutcome(stockLog)) {
  const asked: Confirmation[] = [];
  const http = new RoutedHttpPort([
    [/GET .*stock\/products\/3$/, () => detailsWith(4)],
    [/GET .*objects\/stock_log/, () => log],
    [/POST .*stock\/products\/3\/consume$/, () => recordedOutcome(consumeFixture)],
  ]);
  TestBed.configureTestingModule({
    providers: [
      { provide: HTTP_PORT, useValue: http },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
      ...(answer === null
        ? []
        : [
            {
              provide: CONFIRMER,
              useValue: {
                confirm: (confirmation: Confirmation) => {
                  asked.push(confirmation);
                  return Promise.resolve(answer);
                },
              },
            },
          ]),
    ],
  });
  return {
    http,
    asked,
    conflicts: TestBed.inject(BookingConflicts),
    coordinator: TestBed.inject(TransactionCoordinator),
  };
}

async function conflict(coordinator: TransactionCoordinator) {
  const outcome = await coordinator.book({
    command: bookingCommand('consume', 3, { amount: 1 }),
    label: 'Consume 1',
    expectedAmount: 1,
  });
  if (outcome.status !== 'conflict') throw new Error(`expected a conflict, got ${outcome.status}`);
  return outcome;
}

const context = { name: 'Oat drink', label: 'Consume 1', shown: '1 Carton' };

describe('BookingConflicts', () => {
  it('explains the change with the States S3 text and books against the new amount', async () => {
    const { asked, conflicts, coordinator, http } = setup(true);
    const outcome = await conflict(coordinator);
    const retried = (await conflicts.resolve(outcome, context)) as BookingState | null;
    expect(asked).toEqual([
      {
        title: 'Oat drink was changed on another device',
        body: 'This screen showed 1 Carton; Grocy now has 4 after a purchase on another device. Your Consume 1 was not sent.',
        confirmLabel: 'Consume 1 of 4',
        destructive: false,
      },
    ]);
    expect(retried?.status).toBe('saved');
    expect(coordinator.bookings().map((booking) => booking.request.expectedAmount)).toEqual([4]);
    expect(http.requests.filter((request) => request.method === 'POST')).toHaveLength(1);
  });

  it('sends nothing and drops the booking when cancelled', async () => {
    const { conflicts, coordinator, http } = setup(false, json([]));
    const outcome = await conflict(coordinator);
    expect(await conflicts.resolve(outcome, context)).toBeNull();
    expect(coordinator.bookings()).toEqual([]);
    expect(http.requests.filter((request) => request.method === 'POST')).toHaveLength(0);
  });

  it('names the cause generically when the stock log is empty', async () => {
    const { asked, conflicts, coordinator } = setup(false, json([]));
    await conflicts.resolve(await conflict(coordinator), context);
    expect(asked[0]?.body).toContain('Grocy now has 4 after a change on another device.');
  });

  it('cannot ask without a confirmer', async () => {
    const { conflicts, coordinator } = setup(null);
    expect(conflicts.canAsk).toBe(false);
    expect(await conflicts.resolve(await conflict(coordinator), context)).toBeNull();
  });
});
