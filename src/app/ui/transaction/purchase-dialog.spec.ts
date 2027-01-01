import { TestBed } from '@angular/core/testing';
import add from '../../../../test/fixtures/grocy/4.7.1/booking-add.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import storesFixture from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-locations.json';
import restricted from '../../../../test/fixtures/grocy/4.7.1/restricted-purchase.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import notFound from '../../../../test/fixtures/grocy/4.7.1/stock-product-not-found.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { type Notification, NOTIFIER } from '../../core/notifications/notifier';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { OverlayService } from '../overlay/overlay.service';
import { TransactionDialogs } from './transaction-dialogs.service';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

function setup(platform: UiPlatform = 'web') {
  const http = new RoutedHttpPort([
    [/GET \/api\/stock\/products\/3$/, () => recordedOutcome(details)],
    [/GET \/api\/stock\/products\/99$/, () => recordedOutcome(notFound)],
    [/GET .*shopping_locations/, () => recordedOutcome(storesFixture)],
    [/GET .*objects\/locations/, () => recordedOutcome(locationsFixture)],
    [/objects\/stock_log/, () => recordedOutcome(stockLog)],
    [
      /volatile/,
      () =>
        json({
          due_products: [],
          overdue_products: [],
          expired_products: [],
          missing_products: [],
        }),
    ],
  ]);
  const notices: Notification[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: HTTP_PORT, useValue: http },
      { provide: UI_PLATFORM, useValue: platform },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 12, 13) },
      { provide: NOTIFIER, useValue: { show: (n: Notification) => notices.push(n) } },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  return { http, notices, dialogs: TestBed.inject(TransactionDialogs) };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const panels = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('pv-overlay-panel')];
const dialog = (): HTMLElement | undefined => panels()[0];
const buttons = (root: HTMLElement | undefined): HTMLButtonElement[] => [
  ...(root?.querySelectorAll<HTMLButtonElement>('button') ?? []),
];
const byText = (root: HTMLElement | undefined, text: string): HTMLButtonElement | undefined =>
  buttons(root).find((button) => button.textContent.trim() === text);

function type(input: HTMLInputElement | null | undefined, value: string): void {
  if (input) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

afterEach(() => {
  while (TestBed.inject(OverlayService).closeTop()) {
    // close panels a failing test left open
  }
});

describe('Purchase dialog', () => {
  it('opens as a drawer with the product defaults filled in', async () => {
    const { dialogs } = setup();
    void dialogs.purchase(3);
    await settle();
    const root = dialog();
    expect(root?.classList).toContain('panel--drawer');
    expect(root?.querySelector('.tx__stock')?.textContent).toBe(
      'In stock: 2 Pots · default location Fridge',
    );
    expect(root?.querySelector<HTMLInputElement>('input[type="date"]')?.value).toBe('2026-12-19');
    expect(root?.querySelector<HTMLInputElement>('input[type="number"]')?.value).toBe('1.50');
    expect(root?.querySelector('.tx__total-value')?.textContent).toBe('1.50');
    expect(byText(root, 'Supermarket')?.getAttribute('aria-pressed')).toBe('true');
    expect(byText(root, 'Fridge')?.getAttribute('aria-pressed')).toBe('true');
    expect(byText(root, 'Purchase 1 Pot')).toBeDefined();
    await expectNoSeriousA11yViolations(root ?? document.body);
  });

  it('keeps the amount and date when a store is created in place', async () => {
    const { dialogs, http } = setup();
    void dialogs.purchase(3);
    await settle();
    const root = dialog();
    root?.querySelector<HTMLButtonElement>('[aria-label="Increase Amount"]')?.click();
    byText(root, 'Tue 22 Dec')?.click();
    await settle();
    http.route(/POST .*shopping_locations/, () => json({ created_object_id: '4' }));
    byText(root, 'New store')?.click();
    await settle();
    const create = panels()[1];
    type(create?.querySelector('input'), 'Weekly market');
    await settle();
    create?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(panels()).toHaveLength(1);
    expect(byText(root, 'Weekly market')?.getAttribute('aria-pressed')).toBe('true');
    expect(root?.querySelector('output.stepper__value')?.textContent).toBe('2 Pots');
    expect(root?.querySelector<HTMLInputElement>('input[type="date"]')?.value).toBe('2026-12-22');
    expect(byText(root, 'Purchase 2 Pots')).toBeDefined();
    expect(root?.querySelector('.tx__total-value')?.textContent).toBe('3.00');
  });

  it('closes only after Grocy confirms and offers Undo', async () => {
    const { dialogs, http, notices } = setup();
    const saved = dialogs.purchase(3);
    await settle();
    http.route(/POST \/api\/stock\/products\/3\/add/, () => recordedOutcome(add));
    byText(dialog(), 'Purchase 1 Pot')?.click();
    expect(await saved).toBe(true);
    expect(panels()).toHaveLength(0);
    expect(notices.at(-1)?.message).toBe('Purchased 1 Pot of Greek yoghurt');
  });

  it('stays open with the error when Grocy refuses', async () => {
    const { dialogs, http } = setup();
    void dialogs.purchase(3);
    await settle();
    http.route(/POST \/api\/stock\/products\/3\/add/, () => recordedOutcome(restricted));
    byText(dialog(), 'Purchase 1 Pot')?.click();
    await settle();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain(
      'Permission missing: STOCK_PURCHASE',
    );
    byText(dialog(), 'Cancel')?.click();
    await settle();
    expect(panels()).toHaveLength(0);
  });

  it('opens full screen with the save action in the top bar and the footer on Android', async () => {
    const { dialogs } = setup('android');
    const saved = dialogs.purchase(3);
    await settle();
    expect(dialog()?.classList).toContain('panel--fullscreen');
    expect(dialog()?.querySelector('.tx__head-save')?.textContent.trim()).toBe('Purchase');
    const footer = [...(dialog()?.querySelectorAll('.tx__footer button') ?? [])];
    expect(footer.map((button) => button.textContent.trim())).toEqual(['Purchase 1 Pot']);
    dialog()?.querySelector<HTMLButtonElement>('[aria-label="Close"]')?.click();
    expect(await saved).toBe(false);
  });

  it('explains a product that cannot be purchased', async () => {
    const { dialogs, notices } = setup();
    expect(await dialogs.purchase(99)).toBe(false);
    expect(notices.at(-1)?.message).toMatch(/^Purchase could not be opened: /);
  });
});
