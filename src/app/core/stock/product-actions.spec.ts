import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import * as v from 'valibot';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import { FakeHttpPort } from '../../../testing/fixtures';
import { getStock } from '../../api/grocy/stock';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { Connectivity } from '../connectivity/connectivity.service';
import { NOTIFIER } from '../notifications/notifier';
import { ShoppingListActions } from '../shopping/shopping-list-actions';
import { ProductActions } from './product-actions';
import { EMPTY_REASON, OFFLINE_REASON, QuickActions } from './quick-actions';
import { StockStore } from './stock.store';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';

const items = v.parse(getStock().schema, stockFixture.response.body);
const yoghurt = items.find((item) => item.productId === 3);
if (!yoghurt) throw new Error('Fixture is missing Greek yoghurt');

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

function setup(platform: UiPlatform = 'android') {
  const online = signal(true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'stock/:id', children: [] }]),
      { provide: UI_PLATFORM, useValue: platform },
      { provide: HTTP_PORT, useValue: new FakeHttpPort() },
      { provide: NOTIFIER, useValue: { show: vi.fn() } },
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
    locations: [[2, 'Fridge']],
    units: [[4, { name: 'Pot', namePlural: 'Pots' }]],
    dueSoonDays: 5,
    savedAt: new Date().toISOString(),
  });
  return { online, model: TestBed.inject(ProductActions) };
}

describe('product actions', () => {
  it('lists the product actions with the product header', () => {
    const { model } = setup();
    const actions = model.model(yoghurt);
    expect(actions.name).toBe('Greek yoghurt');
    expect(actions.summary).toBe('2 Pots · Fridge');
    expect(actions.actions.map((action) => [action.label, action.disabledReason])).toEqual([
      ['Consume 1 Pot', null],
      ['Consume all', null],
      ['Mark 1 Pot as opened', null],
      ['Add to shopping list', null],
      ['Product details', null],
    ]);
  });

  it('gives the reason an action is not available', () => {
    const { model, online } = setup();
    const empty = model.model({ ...yoghurt, amount: 0, amountOpened: 0 });
    expect(empty.actions[0]?.disabledReason).toBe(EMPTY_REASON);
    expect(empty.actions[2]?.disabledReason).toBe('No unopened Greek yoghurt in stock');
    online.set(false);
    const offline = model.model(yoghurt);
    expect(offline.actions.slice(0, 4).map((action) => action.disabledReason)).toEqual([
      OFFLINE_REASON,
      OFFLINE_REASON,
      OFFLINE_REASON,
      OFFLINE_REASON,
    ]);
    expect(offline.actions[4]?.disabledReason).toBeNull();
  });

  it('runs each action through the quick actions, the shopping list or the router', async () => {
    const { model } = setup();
    const quick = TestBed.inject(QuickActions);
    const one = vi.spyOn(quick, 'consumeOne').mockResolvedValue(null);
    const all = vi.spyOn(quick, 'consumeAll').mockResolvedValue(null);
    const open = vi.spyOn(quick, 'openOne').mockResolvedValue(null);
    const add = vi
      .spyOn(TestBed.inject(ShoppingListActions), 'addWithUndo')
      .mockResolvedValue(true);
    const actions = model.model(yoghurt).actions;
    actions.forEach((action) => {
      action.run();
    });
    expect(one).toHaveBeenCalledWith(yoghurt);
    expect(all).toHaveBeenCalledWith(yoghurt);
    expect(open).toHaveBeenCalledWith(yoghurt);
    expect(add).toHaveBeenCalledWith({ productId: 3, amount: 1, label: '1 Pot of Greek yoghurt' });
    await settle();
    expect(TestBed.inject(Router).url).toBe('/stock/3');
  });
});
