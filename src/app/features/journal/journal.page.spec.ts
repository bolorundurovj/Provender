import { TestBed } from '@angular/core/testing';
import configFixture from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import productsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import unitsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import volatileFixture from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import undoAgain from '../../../../test/fixtures/grocy/4.7.1/transaction-undo-again.json';
import dueSoon from '../../../../test/fixtures/grocy/4.7.1/user-setting-due-soon-days.json';
import user from '../../../../test/fixtures/grocy/4.7.1/user.json';
import usersFixture from '../../../../test/fixtures/grocy/4.7.1/users-list.json';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { type Notification, NOTIFIER } from '../../core/notifications/notifier';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { JournalPage } from './journal.page';
import { PAGE_ROWS } from './journal.store';

type LogRow = (typeof stockLog.response.body)[number];

const json = (body: unknown): HttpOutcome => ({
  kind: 'response',
  response: { status: 200, contentType: 'application/json', body: JSON.stringify(body) },
});

const newestFirst = (): LogRow[] => [...stockLog.response.body].reverse();

async function render(log: () => HttpOutcome, platform: UiPlatform = 'web') {
  const http = new RoutedHttpPort([
    [/stock_due_soon_days/, () => recordedOutcome(dueSoon)],
    [/GET \/api\/stock\/volatile/, () => recordedOutcome(volatileFixture)],
    [/GET \/api\/stock\/products\/\d+$/, () => recordedOutcome(details)],
    [/GET \/api\/stock$/, () => recordedOutcome(stockFixture)],
    [/objects\/product_groups/, () => recordedOutcome(groupsFixture)],
    [/objects\/locations/, () => recordedOutcome(locationsFixture)],
    [/objects\/quantity_units/, () => recordedOutcome(unitsFixture)],
    [/objects\/products/, () => recordedOutcome(productsFixture)],
    [/objects\/stock_log/, log],
    [/system\/config/, () => recordedOutcome(configFixture)],
    [/GET \/api\/users/, () => recordedOutcome(usersFixture)],
    [/GET \/api\/user$/, () => recordedOutcome(user)],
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
  const fixture = TestBed.createComponent(JournalPage);
  const element = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i += 1) {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
  };
  await settle();
  return { http, notices, element, settle };
}

const titles = (element: HTMLElement): string[] =>
  [...element.querySelectorAll('tbody th')].map((cell) => cell.textContent.trim());
const chip = (element: HTMLElement, label: string): HTMLButtonElement | undefined =>
  [...element.querySelectorAll<HTMLButtonElement>('button[pvChip]')].find(
    (button) => button.textContent.trim() === label,
  );

describe('JournalPage', () => {
  it('lists bookings newest first with Undo only on the newest one', async () => {
    const { element } = await render(() => json(newestFirst()));
    expect([...element.querySelectorAll('thead th')].map((th) => th.textContent.trim())).toEqual([
      'Booking',
      'When and who',
      'Undo',
    ]);
    expect(titles(element)[0]).toBe('Purchase · 3 Packs of Frozen peas');
    expect(element.querySelectorAll('tbody button')).toHaveLength(1);
    expect(element.querySelector('tbody tr td')?.textContent.trim()).toBe('Today, 11:59 · admin');
    expect(element.querySelector('.more')).toBeNull();
    await expectNoSeriousA11yViolations(element);
  });

  it('filters by booking type and explains an empty result', async () => {
    const { element, settle } = await render(() => json(newestFirst()));
    chip(element, 'Consume')?.click();
    await settle();
    expect(titles(element)).toEqual([]);
    expect(element.querySelector('.message')?.textContent.trim()).toBe('No entries yet.');
    chip(element, 'Purchase')?.click();
    await settle();
    expect(titles(element)).toHaveLength(5);
  });

  it('undoes the newest booking in Grocy and shows it as Undone', async () => {
    let undone = false;
    const { element, http, settle } = await render(() => {
      const rows = newestFirst();
      return json(undone ? rows.map((row, i) => (i === 0 ? { ...row, undone: 1 } : row)) : rows);
    });
    http.route(/POST .*transactions\/.*\/undo/, () => {
      undone = true;
      return { kind: 'response', response: { status: 204, contentType: '', body: '' } };
    });
    element.querySelector<HTMLButtonElement>('tbody button')?.click();
    await settle();
    const first = element.querySelector('tbody tr');
    expect(first?.querySelector('.row__undone')?.textContent).toBe('Undone');
    expect(first?.querySelector('.row__title--undone')).not.toBeNull();
    expect(element.querySelectorAll('tbody button')).toHaveLength(1);
    const post = http.requests.find((request) => request.url.endsWith('/undo'));
    expect(post?.url).toBe(
      `/api/stock/transactions/${newestFirst()[0]?.transaction_id ?? ''}/undo`,
    );
  });

  it('keeps the row and shows Grocy’s reason when Undo fails', async () => {
    const { element, http, notices, settle } = await render(() => json(newestFirst()));
    http.route(/POST .*transactions\/.*\/undo/, () => recordedOutcome(undoAgain));
    element.querySelector<HTMLButtonElement>('tbody button')?.click();
    await settle();
    expect(notices.at(-1)?.message).toBe(
      'Undo failed: This transaction was not found or already undone',
    );
    expect(element.querySelector('tbody .row__undone')).toBeNull();
    expect(element.querySelectorAll('tbody button')).toHaveLength(1);
  });

  it('loads older bookings a page at a time', async () => {
    const template = newestFirst()[0];
    if (!template) throw new Error('fixture has no rows');
    const page = (offset: number, count: number): LogRow[] =>
      Array.from({ length: count }, (_, index) => ({
        ...template,
        id: 1000 - offset - index,
        transaction_id: `tx-${String(offset + index)}`,
      }));
    const { element, http, settle } = await render(() => json(page(0, PAGE_ROWS)));
    expect(element.querySelectorAll('tbody tr')).toHaveLength(PAGE_ROWS);
    http.route(/objects\/stock_log.*offset=50/, () => json(page(PAGE_ROWS, 3)));
    element.querySelector<HTMLButtonElement>('.more')?.click();
    await settle();
    expect(element.querySelectorAll('tbody tr')).toHaveLength(PAGE_ROWS + 3);
    expect(element.querySelector('.more')).toBeNull();
    expect(element.querySelectorAll('tbody button')).toHaveLength(1);
  });

  it('shows a list with type icons on Android and reports a log that cannot be loaded', async () => {
    const { element } = await render(() => json(newestFirst()), 'android');
    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelectorAll('.row')).toHaveLength(5);
    expect(element.querySelector('.row__undo')?.getAttribute('aria-label')).toBe(
      'Undo Purchase · 3 Packs of Frozen peas',
    );
    TestBed.resetTestingModule();
    const failed = await render(() => ({ kind: 'network' }));
    expect(failed.element.querySelector('[role="alert"]')?.textContent).toContain(
      'The stock journal could not be loaded: Network',
    );
  });
});
