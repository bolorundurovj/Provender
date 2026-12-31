import { TestBed } from '@angular/core/testing';
import * as v from 'valibot';
import transferFixture from '../../../../test/fixtures/grocy/4.7.1/booking-transfer.json';
import productsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import spoiledRow from '../../../../test/fixtures/grocy/4.7.1/stock-log-spoiled-row.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log.json';
import user from '../../../../test/fixtures/grocy/4.7.1/user.json';
import restrictedUsers from '../../../../test/fixtures/grocy/4.7.1/restricted-users-list.json';
import usersFixture from '../../../../test/fixtures/grocy/4.7.1/users-list.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { getStockLog } from '../../api/grocy/stock';
import { stockLogEntrySchema } from '../../api/grocy/stock.schemas';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { type JournalNames, JournalReader, journalEntries } from './journal';

const NOW = new Date(2026, 11, 12, 13, 0);
const names: JournalNames = {
  products: new Map([
    [3, { name: 'Greek yoghurt', unitId: 4 }],
    [5, { name: 'Frozen peas', unitId: 3 }],
  ]),
  units: new Map([
    [3, { name: 'Pack', namePlural: 'Packs' }],
    [4, { name: 'Pot', namePlural: 'Pots' }],
  ]),
  users: new Map([[1, 'admin']]),
};
const purchases = v.parse(getStockLog().schema, stockLog.response.body);
const spoiled = v.parse(stockLogEntrySchema, spoiledRow.response.body);
const transfer = v.parse(v.array(stockLogEntrySchema), transferFixture.response.body);

describe('journalEntries', () => {
  it('describes each transaction once, newest first by id, with Undo on the newest', () => {
    const rows = [...purchases, spoiled, ...transfer];
    const entries = journalEntries(rows, names, NOW);
    expect(entries[0]).toMatchObject({
      kind: 'transfer',
      title: 'Transfer · 1 Pack of Frozen peas',
      canUndo: true,
    });
    expect(entries[1]).toEqual({
      transactionId: spoiled.transactionId,
      kind: 'spoiled',
      productId: 5,
      title: 'Consume (spoiled) · 1 Pack of Frozen peas',
      meta: 'Today, 12:01 · admin',
      undone: false,
      canUndo: false,
    });
    expect(entries.filter((entry) => entry.canUndo)).toHaveLength(1);
    expect(entries.find((entry) => entry.productId === 3)?.title).toBe(
      'Purchase · 2 Pots of Greek yoghurt',
    );
    expect(entries.find((entry) => entry.productId === 1)?.title).toBe('Purchase');
  });

  it('names both places of a transfer when the locations are known', () => {
    const [unnamed] = journalEntries(transfer, names, NOW);
    expect(unnamed?.meta).not.toContain(' to ');
    const located = { ...names, locations: new Map([[3, 'Freezer']]) };
    expect(journalEntries(transfer, located, NOW)[0]?.meta).not.toContain(' to ');
    const both = {
      ...names,
      locations: new Map([
        [2, 'Fridge'],
        [3, 'Freezer'],
      ]),
    };
    expect(journalEntries(transfer, both, NOW)[0]?.meta).toMatch(/ · admin · Freezer to Fridge$/);
  });

  it('moves Undo past undone transactions and marks inventory direction', () => {
    const undone = { ...spoiled, undone: true };
    const inventory = {
      ...spoiled,
      transactionId: 'inv',
      type: 'inventory-correction' as const,
      amount: 2,
      spoiled: false,
    };
    const entries = journalEntries([undone, inventory], names, NOW);
    expect(entries[0]).toMatchObject({ undone: true, canUndo: false });
    expect(entries[1]).toMatchObject({
      title: 'Inventory correction · 2 Packs of Frozen peas',
      meta: 'Today, 12:01 · admin · added',
      canUndo: true,
    });
    const removed = journalEntries([{ ...inventory, amount: -1 }], names, NOW);
    expect(removed[0]?.meta).toContain('· removed');
  });

  it('shows yesterday, older dates and unknown users', () => {
    const yesterday = { ...spoiled, createdAt: '2026-12-11 08:05:00', userId: 7 };
    const older = { ...spoiled, transactionId: 'old', createdAt: '2026-12-07 19:30:00' };
    const [first, second] = journalEntries([yesterday, older], names, NOW);
    expect(first?.meta).toBe('Yesterday, 08:05 · User 7');
    expect(second?.meta).toBe('Mon 7 Dec 19:30 · admin');
  });

  it('skips stock edits that are not bookings', () => {
    const edit = { ...spoiled, type: 'stock-edit-new' as const };
    expect(journalEntries([edit], names, NOW)).toEqual([]);
  });
});

describe('JournalReader', () => {
  function reader(...responses: Parameters<FakeHttpPort['respond']>): JournalReader {
    TestBed.configureTestingModule({
      providers: [
        { provide: HTTP_PORT, useValue: new FakeHttpPort().respond(...responses) },
        {
          provide: CONNECTION_SOURCE,
          useValue: {
            current: () =>
              Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
          },
        },
      ],
    });
    return TestBed.inject(JournalReader);
  }

  it('reads the log with product and user names', async () => {
    const result = await reader(
      recordedOutcome(stockLog),
      recordedOutcome(productsFixture),
      recordedOutcome(usersFixture),
      recordedOutcome(user),
    ).read(2, new Map([...names.units, [2, { name: 'Piece', namePlural: 'Pieces' }]]), NOW);
    expect(result.ok && result.value.map((entry) => entry.title)).toEqual([
      'Purchase · 3 Packs of Frozen peas',
      'Purchase · 2 Pieces of Eggs',
    ]);
  });

  it('falls back to the current user when users cannot be listed', async () => {
    const result = await reader(
      recordedOutcome(stockLog),
      { kind: 'network' },
      recordedOutcome(restrictedUsers),
      recordedOutcome(user),
    ).read(1, names.units, NOW);
    expect(result.ok && result.value[0]?.meta).toContain('· admin');
    expect(result.ok && result.value[0]?.title).toBe('Purchase');
  });

  it('reports a log that cannot be read', async () => {
    const result = await reader(
      { kind: 'network' },
      { kind: 'network' },
      { kind: 'network' },
      { kind: 'network' },
    ).read(1, names.units, NOW);
    expect(result).toMatchObject({ ok: false, error: { kind: 'Network' } });
  });

  it('works without any user names', async () => {
    const result = await reader(
      recordedOutcome(stockLog),
      recordedOutcome(productsFixture),
      { kind: 'network' },
      { kind: 'network' },
    ).read(1, names.units, NOW);
    expect(result.ok && result.value[0]?.meta).toContain('· User 1');
  });
});
