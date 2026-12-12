import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ApiClient } from '../../src/app/api/core/api-client';
import { bookingCommand, consume, undoTransaction } from '../../src/app/api/grocy/bookings';
import { getProductDetails, getStock } from '../../src/app/api/grocy/stock';
import { BookingCoordinator } from '../../src/app/core/transactions/booking-coordinator';
import { testClient } from '../support/testenv';

describe('booking coordinator against the test Grocy', () => {
  let device: ApiClient;
  let otherDevice: ApiClient;
  let peas: number;
  const cleanup: string[] = [];

  const amount = async (): Promise<number> => {
    const result = await device.request(getProductDetails(peas));
    if (!result.ok) throw new Error(result.error.kind);
    return result.value.stockAmount;
  };

  beforeAll(async () => {
    device = testClient();
    otherDevice = testClient();
    const stock = await device.request(getStock());
    if (!stock.ok) throw new Error(stock.error.kind);
    const item = stock.value.find((entry) => entry.product.name === 'Frozen peas');
    if (!item) throw new Error('Seeded Frozen peas missing; run npm run testenv:reset');
    peas = item.productId;
  });

  afterEach(async () => {
    for (const transactionId of cleanup.splice(0).reverse()) {
      await device.request(undoTransaction(transactionId));
    }
    expect(await amount()).toBe(3);
  });

  it('reports a conflict when another device changed the amount and sends nothing', async () => {
    const coordinator = new BookingCoordinator(device);
    const shown = await amount();
    const other = await otherDevice.request(consume(peas, { amount: 1 }));
    if (!other.ok) throw new Error(other.error.kind);
    cleanup.push(other.value.transactionId);

    const outcome = await coordinator.book({
      command: bookingCommand('consume', peas, { amount: 1 }),
      label: 'Consume 1 Pack of Frozen peas',
      expectedAmount: shown,
    });

    expect(outcome).toEqual({ status: 'conflict', expected: 3, actual: 2 });
    expect(await amount()).toBe(2);
  });

  it('books with the confirmed amount and undoes the booking', async () => {
    const coordinator = new BookingCoordinator(device);
    const outcome = await coordinator.book({
      command: bookingCommand('consume', peas, { amount: 1 }),
      label: 'Consume 1 Pack of Frozen peas',
      expectedAmount: 3,
    });
    expect(outcome.status).toBe('saved');
    expect(await amount()).toBe(2);
    const id = coordinator.bookings()[0]?.id ?? 0;
    expect(await coordinator.undo(id)).toEqual({ ok: true });
    expect(coordinator.bookings()[0]?.state.status).toBe('undone');
  });
});
