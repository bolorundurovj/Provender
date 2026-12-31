import { TestBed } from '@angular/core/testing';
import consumeFixture from '../../../../test/fixtures/grocy/4.7.1/booking-consume.json';
import insufficient from '../../../../test/fixtures/grocy/4.7.1/booking-consume-insufficient.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import notFound from '../../../../test/fixtures/grocy/4.7.1/stock-product-not-found.json';
import productLocations from '../../../../test/fixtures/grocy/4.7.1/stock-product-locations.json';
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
    [/GET .*products\/3\/locations/, () => recordedOutcome(productLocations)],
    [/GET .*products\/3$/, () => recordedOutcome(details)],
    [/GET .*products\/99/, () => recordedOutcome(notFound)],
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

const dialog = (): HTMLElement | null => document.querySelector('pv-overlay-panel');
const byText = (text: string): HTMLButtonElement | undefined =>
  [...(dialog()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (button) => button.textContent.trim() === text,
  );

afterEach(() => {
  while (TestBed.inject(OverlayService).closeTop()) {
    // close panels a failing test left open
  }
});

describe('Consume dialog', () => {
  it('checks the amount against the chosen location before sending', async () => {
    const { dialogs } = setup();
    void dialogs.consume(3);
    await settle();
    expect(dialog()?.classList).toContain('panel--drawer');
    expect(dialog()?.querySelector('.tx__hint')?.textContent).toBe('2 Pots available');
    byText('Fridge (2)')?.click();
    const increase = dialog()?.querySelector<HTMLButtonElement>('[aria-label="Increase Amount"]');
    increase?.click();
    increase?.click();
    await settle();
    expect(dialog()?.querySelector('.tx__error-text')?.textContent).toBe(
      'Only 2 Pots in stock at Fridge.',
    );
    expect(byText('Consume 3 Pots')?.disabled).toBe(true);
    await expectNoSeriousA11yViolations(dialog() ?? document.body);
  });

  it('consumes as spoiled and closes after Grocy confirms', async () => {
    const { dialogs, http, notices } = setup();
    const saved = dialogs.consume(3);
    await settle();
    dialog()?.querySelector<HTMLElement>('pv-switch input, pv-switch button')?.click();
    await settle();
    http.route(/POST .*products\/3\/consume/, () => recordedOutcome(consumeFixture));
    byText('Consume 1 Pot')?.click();
    expect(await saved).toBe(true);
    const post = http.requests.find((request) => request.url.endsWith('/consume'));
    expect(post?.body).toEqual({ type: 'json', value: { amount: 1, spoiled: true } });
    expect(notices.at(-1)?.message).toBe('Removed 1 Pot of Greek yoghurt from stock (spoiled)');
  });

  it('offers to consume what Grocy has when there is less than entered (States S3)', async () => {
    const { dialogs, http } = setup();
    const saved = dialogs.consume(3);
    await settle();
    dialog()?.querySelector<HTMLButtonElement>('[aria-label="Increase Amount"]')?.click();
    await settle();
    http.route(/POST .*products\/3\/consume/, () => recordedOutcome(insufficient));
    let reads = 0;
    http.route(/GET .*products\/3$/, () => {
      reads += 1;
      return json({ ...details.response.body, stock_amount: reads === 1 ? 2 : 1 });
    });
    byText('Consume 2 Pots')?.click();
    await settle();
    const problem = dialog()?.querySelector('.tx__problem');
    expect(problem?.querySelector('strong')?.textContent).toBe(
      'Only 1 Pot of Greek yoghurt in stock',
    );
    expect(problem?.textContent).toContain(
      'You entered 2. Consume the 1 Pot in stock, or use Inventory if the stock amount is wrong.',
    );
    http.route(/POST .*products\/3\/consume/, () => recordedOutcome(consumeFixture));
    byText('Consume 1')?.click();
    expect(await saved).toBe(true);
    const posts = http.requests.filter((request) => request.url.endsWith('/consume'));
    expect(posts.at(-1)?.body).toEqual({ type: 'json', value: { amount: 1, spoiled: false } });
  });

  it('marks an amount as opened full screen on Android', async () => {
    const { dialogs } = setup('android');
    void dialogs.open(3);
    await settle();
    expect(dialog()?.classList).toContain('panel--fullscreen');
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Mark as opened · Greek yoghurt');
    expect(dialog()?.querySelector('pv-switch')).toBeNull();
    expect(dialog()?.querySelector('.tx__hint')?.textContent).toBe('2 Pots unopened');
    expect(dialog()?.querySelector('.tx__head-save')?.textContent.trim()).toBe('Mark');
  });

  it('explains a product that cannot be consumed', async () => {
    const { dialogs, notices } = setup();
    expect(await dialogs.open(99)).toBe(false);
    expect(notices.at(-1)?.message).toMatch(/^Mark as opened could not be opened: /);
  });
});
