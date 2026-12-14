import { TodayComponent } from './today.component';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { HouseholdStore } from '../../core/household/household.store';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import configFixture from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import productsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import unitsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import shoppingFixture from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-list.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import volatileFixture from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import undoAgain from '../../../../test/fixtures/grocy/4.7.1/transaction-undo-again.json';
import dueSoon from '../../../../test/fixtures/grocy/4.7.1/user-setting-due-soon-days.json';
import user from '../../../../test/fixtures/grocy/4.7.1/user.json';
import usersFixture from '../../../../test/fixtures/grocy/4.7.1/users-list.json';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { renderPageActions } from '../../../testing/page-actions';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { type Notification, NOTIFIER } from '../../core/notifications/notifier';
import { QuickActions } from '../../core/stock/quick-actions';
import { StockStore } from '../../core/stock/stock.store';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { DashboardPage } from './dashboard.page';
import { namesText } from './dashboard.store';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

describe('DashboardPage', () => {
  let http: FakeHttpPort;
  let element: HTMLElement;
  let notifications: Notification[];
  let settle: () => Promise<void>;

  beforeEach(async () => {
    http = new FakeHttpPort().respond(
      recordedOutcome(dueSoon),
      recordedOutcome(stockFixture),
      recordedOutcome(volatileFixture),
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
    notifications = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: HouseholdStore,
          useValue: { load: vi.fn(), due: () => [], tasks: () => [], reset: vi.fn() },
        },
        provideRouter([{ path: 'stock', children: [] }]),
        { provide: HTTP_PORT, useValue: http },
        { provide: CLOCK, useValue: () => new Date(2026, 11, 12, 13) },
        { provide: NOTIFIER, useValue: { show: (n: Notification) => notifications.push(n) } },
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
    element = fixture.nativeElement as HTMLElement;
    settle = async () => {
      for (let i = 0; i < 4; i += 1) {
        await new Promise((resolve) => setTimeout(resolve));
        await fixture.whenStable();
      }
    };
    await settle();
  });

  it('shows the four status cards with counts equal to /stock/volatile', () => {
    const cards = [...element.querySelectorAll('.card')];
    expect(cards.map((card) => card.textContent)).toEqual([
      'Expired, 1 product: Milk',
      'Overdue, 1 product: Bread',
      'Due soon, 1 product: Greek yoghurt',
      'Below min. stock, 1 product: Eggs',
    ]);
  });

  it('opens the status drawer from a card and the stock overview for all attention items', async () => {
    const router = TestBed.inject(Router);
    element.querySelector<HTMLButtonElement>('.card--overdue')?.click();
    await settle();
    const panel = document.querySelector('pv-overlay-panel');
    expect(panel?.classList).toContain('panel--drawer');
    expect(panel?.getAttribute('aria-label')).toBe('Overdue');
    TestBed.inject(OverlayService).closeTop();
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent.includes('Open in stock overview'))
      ?.click();
    await settle();
    expect(router.url).toBe('/stock');
    expect(TestBed.inject(StockStore).filters().status).toBe('attention');
  });

  it('lists due soon, overdue and expired products with Consume 1 and Spoiled in order', () => {
    const rows = [...element.querySelectorAll('.attention')];
    expect(rows.map((row) => row.querySelector('.attention__name')?.textContent)).toEqual([
      'Milk',
      'Bread',
      'Greek yoghurt',
    ]);
    expect(rows[0]?.textContent).toContain('Expired · 2 days ago');
    expect(rows[2]?.textContent).toContain('2 Pots · Fridge');
    const actions = [...(rows[0]?.querySelectorAll('a, button') ?? [])].map(
      (control) => control.getAttribute('aria-label') ?? control.textContent.trim(),
    );
    expect(actions).toEqual([
      'Milk1 Pack · Fridge',
      'Consume 1 of Milk',
      'Consume 1 of Milk as spoiled',
    ]);
  });

  it('books Consume 1 and Spoiled through the quick actions', () => {
    const quick = TestBed.inject(QuickActions);
    const consume = vi.spyOn(quick, 'consumeOne').mockResolvedValue(null);
    const row = element.querySelectorAll('.attention')[1];
    row?.querySelector<HTMLButtonElement>('[aria-label="Consume 1 of Bread"]')?.click();
    row?.querySelector<HTMLButtonElement>('[aria-label="Consume 1 of Bread as spoiled"]')?.click();
    expect(consume).toHaveBeenNthCalledWith(1, expect.objectContaining({ productId: 2 }));
    expect(consume).toHaveBeenNthCalledWith(2, expect.objectContaining({ productId: 2 }), {
      spoiled: true,
    });
  });

  it('summarises the shopping list', () => {
    expect(
      element.querySelector('.shopping__summary')?.textContent.replace(/\s+/g, ' ').trim(),
    ).toBe('1 item to buy');
    expect([...element.querySelectorAll('.shopping__item')].map((i) => i.textContent)).toEqual([
      'Butter',
    ]);
  });

  it('shows the latest journal entries with Undo on the newest and reports undo failures', async () => {
    const entries = [...element.querySelectorAll('.journal')];
    expect(entries).toHaveLength(3);
    expect(entries[0]?.textContent).toContain('Purchase · 3 Packs of Frozen peas');
    const undo = entries[0]?.querySelector<HTMLButtonElement>('button');
    expect(undo?.textContent.trim()).toBe('Undo');
    expect(element.querySelectorAll('.journal button')).toHaveLength(1);
    http.respond(recordedOutcome(undoAgain));
    undo?.click();
    await settle();
    expect(notifications.at(-1)?.message).toBe(
      'Undo failed: This transaction was not found or already undone',
    );
  });

  it('offers New product in the page header, which opens the product form', () => {
    const create = vi.spyOn(TestBed.inject(ProductFormDialogs), 'create').mockResolvedValue(null);
    const actions = renderPageActions();
    expect(actions.root.querySelector('a')?.getAttribute('href')).toBe('/scan');
    const button = actions.root.querySelector<HTMLButtonElement>('button');
    expect(button?.textContent.trim()).toBe('New product');
    button?.click();
    expect(create).toHaveBeenCalledWith(button);
    actions.destroy();
  });

  it('has no serious accessibility violations', async () => {
    await expectNoSeriousA11yViolations(element);
  });
});

describe('namesText', () => {
  it.each([
    [[], 'None'],
    [['Milk'], 'Milk'],
    [['Milk', 'Bread'], 'Milk, Bread'],
    [['Milk', 'Bread', 'Eggs', 'Peas'], 'Milk, Bread and 2 more'],
  ])('lists %j as %s', (names, text) => {
    expect(namesText(names)).toBe(text);
  });
});

describe('DashboardPage without data', () => {
  it('shows the empty attention state when nothing needs attention', async () => {
    const empty = new FakeHttpPort().respond(
      json({ value: 5 }),
      json([]),
      json({ due_products: [], overdue_products: [], expired_products: [], missing_products: [] }),
      json([]),
      json([]),
      json([]),
      json({}),
      json([]),
      json([]),
      json([]),
      json([]),
      { kind: 'network' },
      json([]),
    );
    TestBed.configureTestingModule({
      providers: [
        {
          provide: HouseholdStore,
          useValue: { load: vi.fn(), due: () => [], tasks: () => [], reset: vi.fn() },
        },
        provideRouter([]),
        { provide: HTTP_PORT, useValue: empty },
        { provide: NOTIFIER, useValue: { show: vi.fn() } },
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
    for (let i = 0; i < 4; i += 1) {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.panel__empty')?.textContent).toBe('Nothing here right now.');
    expect(element.querySelector('.shopping')).toBeNull();
    expect(element.querySelector('.journal__empty')?.textContent).toBe('No entries yet.');
    expect(element.querySelector('.card--expired')?.textContent).toBe('Expired, 0 products: None');
  });
});
