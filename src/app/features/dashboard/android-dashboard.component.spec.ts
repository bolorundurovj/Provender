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
import { UI_PLATFORM } from '../../platform/platform';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { NOTIFIER } from '../../core/notifications/notifier';
import { ICONS } from '../../ui/icon/icons';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { DashboardPage } from './dashboard.page';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

async function render(http: FakeHttpPort): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [
      { provide: HouseholdStore, useValue: { load: () => undefined, due: () => [] } },
      provideRouter([{ path: 'stock', children: [] }]),
      { provide: UI_PLATFORM, useValue: 'android' },
      { provide: HTTP_PORT, useValue: http },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 12, 13) },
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
  return fixture.nativeElement as HTMLElement;
}

describe('Android dashboard', () => {
  let element: HTMLElement;

  beforeEach(async () => {
    element = await render(
      new FakeHttpPort().respond(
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
      ),
    );
  });

  it('renders the Android layout instead of the web board', () => {
    expect(element.querySelector('pv-android-dashboard')).not.toBeNull();
    expect(element.querySelector('.attention')).toBeNull();
    expect(element.querySelector('h2')?.textContent).toBe('Stock');
  });

  it('names each status card the way TalkBack reads it, with counts from /stock/volatile', () => {
    const cards = [...element.querySelectorAll<HTMLButtonElement>('.card')];
    expect(cards.map((card) => card.textContent)).toEqual([
      'Expired, 1 product: Milk',
      'Overdue, 1 product: Bread',
      'Due soon, 1 product: Greek yoghurt',
      'Below min. stock, 1 product: Eggs',
    ]);
    expect(cards.every((card) => !card.hasAttribute('aria-label'))).toBe(true);
  });

  it('opens the status sheet for the tapped card', async () => {
    element.querySelector<HTMLButtonElement>('.card--dueSoon')?.click();
    await new Promise((resolve) => setTimeout(resolve));
    const panel = document.querySelector('pv-overlay-panel');
    expect(panel?.classList).toContain('panel--sheet');
    expect(panel?.getAttribute('aria-label')).toBe('Due soon');
    expect(panel?.querySelector('.status__name')?.textContent).toBe('Greek yoghurt');
    TestBed.inject(OverlayService).closeTop();
  });

  it('links the shopping list card with its summary', () => {
    const card = element.querySelector('.shopping');
    expect(card?.getAttribute('href')).toBe('/shopping-list');
    expect(card?.textContent.replace(/\s+/g, ' ').trim()).toBe('Shopping list 1 item to buy');
  });

  it('shows the journal with a type icon per entry and Undo on the latest booking', () => {
    const rows = [...element.querySelectorAll('.journal__row')];
    expect(rows).toHaveLength(3);
    expect(rows[0]?.querySelector('.journal__title')?.textContent).toBe(
      'Purchase · 3 Packs of Frozen peas',
    );
    expect(rows[0]?.querySelector('path')?.getAttribute('d')).toBe(ICONS.plus);
    expect(element.querySelectorAll('.journal__undo')).toHaveLength(1);
    expect(rows[0]?.querySelector('.journal__undo')?.getAttribute('aria-label')).toBe(
      'Undo Purchase · 3 Packs of Frozen peas',
    );
  });

  it('has no serious accessibility violations', async () => {
    await expectNoSeriousA11yViolations(element);
  });
});

describe('Android dashboard without data', () => {
  it('reads zero counts in plural and explains an empty journal', async () => {
    const element = await render(
      new FakeHttpPort().respond(
        json({ value: 5 }),
        json([]),
        json({
          due_products: [],
          overdue_products: [],
          expired_products: [],
          missing_products: [],
        }),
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
      ),
    );
    expect(element.querySelector('.card--belowMin')?.textContent).toBe(
      'Below min. stock, 0 products: None',
    );
    expect(element.querySelector('.journal__empty')?.textContent).toBe('No entries yet.');
    expect(element.querySelector('.shopping')).toBeNull();
  });
});
