import { TodayComponent } from './today.component';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { HouseholdStore } from '../../core/household/household.store';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import configFixture from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import productsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import unitsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import shoppingFixture from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-list.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import volatileFixture from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import dueSoon from '../../../../test/fixtures/grocy/4.7.1/user-setting-due-soon-days.json';
import user from '../../../../test/fixtures/grocy/4.7.1/user.json';
import usersFixture from '../../../../test/fixtures/grocy/4.7.1/users-list.json';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { NOTIFIER } from '../../core/notifications/notifier';

import { UI_PLATFORM } from '../../platform/platform';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { DashboardPage } from './dashboard.page';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});
const noContent: HttpOutcome = {
  kind: 'response',
  response: { status: 204, contentType: '', body: '' },
};
const forbidden: HttpOutcome = {
  kind: 'response',
  response: {
    status: 403,
    contentType: 'application/json',
    body: JSON.stringify({ error_message: 'Permission missing: SHOPPINGLIST_ITEMS_ADD' }),
  },
};

const listWith = (...productIds: number[]): HttpOutcome =>
  json(
    productIds.map((productId, index) => ({
      id: index + 1,
      product_id: productId,
      note: null,
      amount: 1,
      shopping_list_id: 1,
      done: 0,
    })),
  );

const volatileBody = volatileFixture.response.body;
const eggs = volatileBody.missing_products[0];
const twoMissing = {
  ...volatileBody,
  missing_products: [
    eggs,
    {
      ...eggs,
      id: 5,
      name: 'Frozen peas',
      amount_missing: 2,
      product: { ...eggs?.product, id: 5 },
    },
  ],
};

interface Setup {
  readonly http: FakeHttpPort;
  readonly notices: { message: string; undo?: () => void }[];
}

async function openPanel(card: string, volatile: unknown = volatileBody): Promise<Setup> {
  const http = new FakeHttpPort().respond(
    recordedOutcome(dueSoon),
    recordedOutcome(stockFixture),
    json(volatile),
    recordedOutcome(groupsFixture),
    recordedOutcome(locationsFixture),
    recordedOutcome(unitsFixture),
    recordedOutcome(configFixture),
    recordedOutcome(stockLog),
    recordedOutcome(productsFixture),
    recordedOutcome(usersFixture),
    recordedOutcome(user),
    recordedOutcome(shoppingFixture),
    recordedOutcome(productsFixture),
  );
  const notices: Setup['notices'] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: HouseholdStore, useValue: { load: () => undefined, due: () => [] } },
      provideRouter([{ path: 'stock/:id', children: [] }]),
      { provide: UI_PLATFORM, useValue: 'web' },
      { provide: HTTP_PORT, useValue: http },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 12, 13) },
      { provide: NOTIFIER, useValue: { show: (n: Setup['notices'][number]) => notices.push(n) } },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  TestBed.overrideComponent(TodayComponent, {
    add: {
      providers: [
        { provide: MealPlanStore, useValue: { start: () => undefined, current: () => [] } },
      ],
    },
  });
  const fixture = TestBed.createComponent(DashboardPage);
  await settle(fixture);
  (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(card)?.click();
  await settle(fixture);
  return { http, notices };
}

async function settle(fixture: { whenStable: () => Promise<unknown> }): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }
}

const panel = (): HTMLElement => {
  const element = document.querySelector<HTMLElement>('pv-overlay-panel');
  if (!element) {
    throw new Error('panel not open');
  }
  return element;
};

const buttons = (): string[] =>
  [...panel().querySelectorAll('.status__action')].map((b) => b.getAttribute('aria-label') ?? '');

afterEach(() => {
  while (TestBed.inject(OverlayService).closeTop()) {
    // close every panel left open by a test
  }
});

describe('StatusPanelComponent', () => {
  it('lists expired items with Consume (spoiled) first and closes on Close', async () => {
    await openPanel('.card--expired');
    expect(panel().querySelector('.status__title')?.textContent).toBe('Expired');
    expect(panel().querySelector('.status__sub')?.textContent).toContain('Past their expiration');
    expect(panel().querySelector('.status__amount')?.textContent).toBe('1 Pack · Fridge');
    expect(panel().querySelector('.status__detail')?.textContent).toBe(
      'Expires Thu 10 Dec · 2 days ago',
    );
    expect(buttons()).toEqual(['Consume (spoiled), Milk', 'Consume 1, Milk']);
    panel().querySelector<HTMLButtonElement>('.status__close')?.click();
    expect(document.querySelector('pv-overlay-panel')).toBeNull();
  });

  it('offers Consume 1, Mark as opened and Consume (spoiled) for due soon items', async () => {
    await openPanel('.card--dueSoon');
    expect(panel().querySelector('.status__sub')?.textContent).toBe('Due within the next 5 days.');
    expect(buttons()).toEqual([
      'Consume 1, Greek yoghurt',
      'Mark as opened, Greek yoghurt',
      'Consume (spoiled), Greek yoghurt',
    ]);
    await expectNoSeriousA11yViolations(panel());
  });

  it('adds a below-min product with the missing amount and Undo removes it', async () => {
    const { http, notices } = await openPanel('.card--belowMin');
    expect(panel().querySelector('.status__detail')?.textContent).toBe(
      '2 of 6 · Not on the shopping list',
    );
    http.respond(noContent, listWith(6, 4), recordedOutcome(productsFixture));
    panel().querySelector<HTMLButtonElement>('.status__action')?.click();
    await vi.waitFor(() => {
      expect(notices.at(-1)?.message).toBe('Added 4 Pieces of Eggs to the shopping list');
    });
    const add = http.requests.find((r) => r.url.endsWith('add-product'));
    expect(add?.body).toEqual({
      type: 'json',
      value: { product_id: 4, list_id: 1, product_amount: 4 },
    });
    expect(buttons()).toEqual(['On the list, Eggs']);
    http.respond(noContent, recordedOutcome(shoppingFixture), recordedOutcome(productsFixture));
    notices.at(-1)?.undo?.();
    await vi.waitFor(() => {
      expect(http.requests.some((r) => r.url.endsWith('remove-product'))).toBe(true);
    });
  });

  it('marks failed bulk rows for retry and never re-sends the successes', async () => {
    const { http, notices } = await openPanel('.card--belowMin', twoMissing);
    http.respond(noContent, forbidden, listWith(6, 4), recordedOutcome(productsFixture));
    panel().querySelector<HTMLButtonElement>('.status__bulk-button')?.click();
    await vi.waitFor(() => {
      expect(notices.at(-1)?.message).toBe('Added 1 product to the shopping list, 1 not added');
    });
    expect(panel().querySelector('.status__failure')?.textContent).toBe(
      'Not added: Permission missing: SHOPPINGLIST_ITEMS_ADD',
    );
    expect(buttons()).toEqual(['On the list, Eggs', 'Retry, Frozen peas']);
    http.respond(noContent, listWith(6, 4, 5), recordedOutcome(productsFixture));
    panel().querySelector<HTMLButtonElement>('.status__bulk-button')?.click();
    await vi.waitFor(() => {
      expect(document.querySelector('pv-overlay-panel')).toBeNull();
    });
    const adds = http.requests
      .filter((r) => r.url.endsWith('add-product'))
      .map((r) => (r.body as { value: { product_id: number } }).value.product_id);
    expect(adds).toEqual([4, 5, 5]);
    expect(notices.at(-1)?.message).toBe('Added 1 product to the shopping list');
  });

  it('shows the empty state when nothing has the status', async () => {
    await openPanel('.card--belowMin', { ...volatileBody, missing_products: [] });
    expect(panel().querySelector('.status__empty')?.textContent).toBe('Nothing here right now.');
  });
});
