import { TestBed } from '@angular/core/testing';
import insufficient from '../../../../test/fixtures/grocy/4.7.1/booking-consume-insufficient.json';
import higher from '../../../../test/fixtures/grocy/4.7.1/booking-inventory-higher.json';
import transferFixture from '../../../../test/fixtures/grocy/4.7.1/booking-transfer.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import productLocations from '../../../../test/fixtures/grocy/4.7.1/stock-product-locations.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { type Notification, NOTIFIER } from '../../core/notifications/notifier';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM } from '../../platform/platform';
import { OverlayService } from '../overlay/overlay.service';
import { TransactionDialogs } from './transaction-dialogs.service';

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

function setup() {
  const http = new RoutedHttpPort([
    [/GET .*products\/3\/locations/, () => recordedOutcome(productLocations)],
    [/GET .*products\/3$/, () => recordedOutcome(details)],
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
      { provide: UI_PLATFORM, useValue: 'web' },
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
const byText = (root: HTMLElement | undefined, text: string): HTMLButtonElement | undefined =>
  [...(root?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (button) => button.textContent.trim() === text,
  );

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

describe('Transfer dialog', () => {
  it('transfers to a location created in place without entering anything again (W6)', async () => {
    const { dialogs, http, notices } = setup();
    const saved = dialogs.transfer(3);
    await settle();
    const root = panels()[0];
    expect(byText(root, 'Fridge (2)')?.getAttribute('aria-pressed')).toBe('true');
    expect(byText(root, 'Transfer 1 Pot')?.disabled).toBe(true);
    await expectNoSeriousA11yViolations(root ?? document.body);
    http.route(/POST .*objects\/locations/, () => json({ created_object_id: '7' }));
    byText(root, 'New location')?.click();
    await settle();
    type(panels()[1]?.querySelector('input'), 'Garage freezer');
    await settle();
    panels()[1]?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(byText(root, 'Garage freezer')?.getAttribute('aria-pressed')).toBe('true');
    http.route(/POST .*products\/3\/transfer/, () => recordedOutcome(transferFixture));
    byText(root, 'Transfer 1 Pot')?.click();
    expect(await saved).toBe(true);
    const post = http.requests.find((request) => request.url.endsWith('/transfer'));
    expect(post?.body).toEqual({
      type: 'json',
      value: { amount: 1, location_id_from: 2, location_id_to: 7 },
    });
    expect(notices.at(-1)?.message).toMatch(/^Transferred 1 Pot of Greek yoghurt from /);
  });
});

describe('Inventory dialog', () => {
  it('offers the due date from the start and asks for location only when stock is added', async () => {
    const { dialogs, http, notices } = setup();
    const saved = dialogs.inventory(3);
    await settle();
    const root = panels()[0];
    expect(root?.querySelector('.tx__hint')?.textContent).toBe('No change');
    const due = root?.querySelector<HTMLInputElement>('input[type="date"]');
    expect(due?.value).toBe('2026-12-19');
    expect(root?.textContent).toContain('Grocy uses this date only for stock the new amount adds.');
    expect(root?.textContent).not.toContain('Location for added stock');
    if (due) {
      due.value = '2027-01-05';
      due.dispatchEvent(new Event('input', { bubbles: true }));
    }
    expect(root?.querySelector('.tx__info')?.textContent.trim()).toBe(
      'Enter the amount you actually have. Grocy books the difference as an inventory correction.',
    );
    root?.querySelector<HTMLButtonElement>('[aria-label="Increase New stock amount"]')?.click();
    await settle();
    expect(root?.querySelector('.tx__hint')?.textContent).toBe('Adds 1 Pot');
    expect(root?.querySelector<HTMLInputElement>('input[type="date"]')?.value).toBe('2027-01-05');
    expect(root?.textContent).not.toContain('Grocy uses this date only');
    expect(root?.textContent).toContain('Location for added stock');
    http.route(/POST .*products\/3\/inventory/, () => recordedOutcome(higher));
    byText(root, 'Save stock amount')?.click();
    expect(await saved).toBe(true);
    const post = http.requests.find((request) => request.url.endsWith('/inventory'));
    expect(post?.body).toEqual({
      type: 'json',
      value: { new_amount: 3, best_before_date: '2027-01-05', location_id: 2 },
    });
    expect(notices.at(-1)?.message).toBe('Stock amount of Greek yoghurt is now 3 Pots');
  });

  it('opens from the insufficient stock state of the Consume dialog', async () => {
    const { dialogs, http } = setup();
    const consumed = dialogs.consume(3);
    await settle();
    let reads = 0;
    http.route(/GET .*products\/3$/, () => {
      reads += 1;
      return json({ ...details.response.body, stock_amount: reads === 1 ? 2 : 1 });
    });
    http.route(/POST .*products\/3\/consume/, () => recordedOutcome(insufficient));
    byText(panels()[0], 'Consume 1 Pot')?.click();
    await settle();
    byText(panels()[0], 'Inventory')?.click();
    await settle();
    expect(panels()[0]?.getAttribute('aria-label')).toBe('Inventory · Greek yoghurt');
    TestBed.inject(OverlayService).closeTop();
    expect(await consumed).toBe(false);
  });
});
