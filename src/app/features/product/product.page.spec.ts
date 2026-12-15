import { OverlayHandle } from '../../ui/overlay/overlay-ref';
import { ProductActionsSheet } from '../../ui/product-actions/product-actions-sheet';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import configFixture from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import productsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import storesFixture from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-locations.json';
import unitsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log.json';
import notFound from '../../../../test/fixtures/grocy/4.7.1/stock-product-not-found.json';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import entries from '../../../../test/fixtures/grocy/4.7.1/stock-product-entries.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import volatileFixture from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import dueSoon from '../../../../test/fixtures/grocy/4.7.1/user-setting-due-soon-days.json';
import user from '../../../../test/fixtures/grocy/4.7.1/user.json';
import usersFixture from '../../../../test/fixtures/grocy/4.7.1/users-list.json';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { type Notification, NOTIFIER } from '../../core/notifications/notifier';
import { QuickActions } from '../../core/stock/quick-actions';
import { TransactionDialogs } from '../../ui/transaction/transaction-dialogs.service';
import { productTitle } from './product-title';
import { ProductPage } from './product.page';
import { renderPageActions } from '../../../testing/page-actions';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';

const json = (body: unknown, status = 200): HttpOutcome => ({
  kind: 'response',
  response: { status, contentType: 'application/json', body: JSON.stringify(body) },
});

const barcode = {
  id: 3,
  product_id: 3,
  barcode: '4012345678901',
  qu_id: 4,
  amount: 1,
  shopping_location_id: null,
  last_price: null,
  row_created_timestamp: '2026-12-12 11:59:04',
  note: null,
};

function grocy(): RoutedHttpPort {
  return new RoutedHttpPort([
    [/user\/settings\/stock_due_soon_days/, () => recordedOutcome(dueSoon)],
    [/GET \/api\/stock\/volatile/, () => recordedOutcome(volatileFixture)],
    [/GET \/api\/stock\/products\/3\/entries/, () => recordedOutcome(entries)],
    [/GET \/api\/stock\/products\/3$/, () => recordedOutcome(details)],
    [/GET \/api\/stock\/products\/99/, () => recordedOutcome(notFound)],
    [/GET \/api\/stock$/, () => recordedOutcome(stockFixture)],
    [/objects\/product_groups/, () => recordedOutcome(groupsFixture)],
    [/objects\/locations/, () => recordedOutcome(locationsFixture)],
    [/objects\/quantity_units/, () => recordedOutcome(unitsFixture)],
    [/objects\/shopping_locations/, () => recordedOutcome(storesFixture)],
    [/objects\/product_barcodes/, () => json([barcode])],
    [/objects\/stock_log/, () => recordedOutcome(stockLog)],
    [/objects\/products/, () => recordedOutcome(productsFixture)],
    [/system\/config/, () => recordedOutcome(configFixture)],
    [/GET \/api\/users/, () => recordedOutcome(usersFixture)],
    [/GET \/api\/user$/, () => recordedOutcome(user)],
  ]);
}

async function open(
  path: string,
  platform: UiPlatform = 'web',
  http = grocy(),
): Promise<{ element: HTMLElement; http: RoutedHttpPort; notices: Notification[] }> {
  const notices: Notification[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'stock/:productId', title: productTitle, component: ProductPage },
        { path: 'stock', children: [] },
      ]),
      { provide: UI_PLATFORM, useValue: platform },
      { provide: HTTP_PORT, useValue: http },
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
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(path);
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    await harness.fixture.whenStable();
  }
  return { element: harness.routeNativeElement ?? document.body, http, notices };
}

const text = (element: Element | null | undefined): string =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('ProductPage', () => {
  it('offers Edit product in the header and reloads the product after a save', async () => {
    const { http } = await open('/stock/3');
    const edit = vi
      .spyOn(TestBed.inject(ProductFormDialogs), 'edit')
      .mockResolvedValue({ productId: 3, name: 'Greek yoghurt', purchased: false });
    const actions = renderPageActions();
    const button = actions.root.querySelector<HTMLButtonElement>('button');
    expect(button?.textContent.trim()).toBe('Edit product');
    const before = http.requests.length;
    button?.click();
    for (let i = 0; i < 6; i += 1) {
      await new Promise((resolve) => setTimeout(resolve));
    }
    expect(edit).toHaveBeenCalledWith(3, button);
    expect(http.requests.length).toBeGreaterThan(before);
    actions.destroy();
  });

  it('shows Edit product as an app bar icon on Android', async () => {
    await open('/stock/3', 'android');
    const actions = renderPageActions();
    expect(actions.root.querySelector('button')?.getAttribute('aria-label')).toBe('Edit product');
    const sheet = vi
      .spyOn(TestBed.inject(ProductActionsSheet), 'open')
      .mockReturnValue(new OverlayHandle(1, 'sheet', vi.fn()));
    const more = actions.root.querySelector<HTMLButtonElement>('[aria-label="More actions"]');
    more?.click();
    expect(sheet).toHaveBeenCalledWith(expect.anything(), more);
    actions.destroy();
  });

  it('shows amount, opened text, status, facts, barcodes and the product journal', async () => {
    const { element, http } = await open('/stock/3');
    expect(text(element.querySelector('.summary__amount'))).toBe('2 Pots');
    expect(text(element.querySelector('.summary__opened'))).toBe('Dairy · Fridge');
    expect(text(element.querySelector('pv-status-chip'))).toBe('Due soon · in 2 days');
    expect(text(element.querySelector('.summary__primary'))).toBe('Consume 1 Pot');
    const facts = [...element.querySelectorAll('.facts__item')].map(
      (item) => `${text(item.querySelector('dt'))}: ${text(item.querySelector('dd'))}`,
    );
    expect(facts).toContain('Due date type: Best before date');
    expect(facts).toContain('Default due days: 7 days');
    expect(facts).toContain('Due days after opening: Unchanged');
    expect(facts).toContain('Default store: Supermarket');
    expect(text(element.querySelector('.line__main--code'))).toBe('4012345678901');
    expect(text(element.querySelector('.line__note'))).toBe('Amount 1 Pot');
    expect(element.querySelectorAll('.line__main--code')).toHaveLength(1);
    expect([...element.querySelectorAll('.line--journal .line__main')].map((l) => text(l))).toEqual(
      ['Purchase · 2 Pots of Greek yoghurt'],
    );
    expect(
      http.requests.some((r) => r.url.includes('stock_log') && r.url.includes('product_id%3D3')),
    ).toBe(true);
    expect(
      http.requests.some(
        (r) => r.url.includes('product_barcodes') && r.url.includes('product_id%3D3'),
      ),
    ).toBe(true);
  });

  it('lists stock entries in a table on the web with a per-entry Consume', async () => {
    const { element } = await open('/stock/3');
    const row = element.querySelector('tbody tr');
    expect([...(row?.querySelectorAll('td') ?? [])].map((cell) => text(cell))).toEqual([
      '2 Pots',
      'Best before Mon 14 Dec · in 2 days',
      'Fridge',
      '$1.50 per Pot Consume',
    ]);
    expect(row?.querySelector('.entry__due--dueSoon')).not.toBeNull();
    await expectNoSeriousA11yViolations(element);
  });

  it('books Consume 1 and a stock entry, and opens the booking dialogs', async () => {
    const { element } = await open('/stock/3');
    const quick = TestBed.inject(QuickActions);
    const dialogs = TestBed.inject(TransactionDialogs);
    const one = vi.spyOn(quick, 'consumeOne').mockResolvedValue(null);
    const entry = vi.spyOn(quick, 'consumeEntry').mockResolvedValue(null);
    const opened = vi.spyOn(dialogs, 'open').mockResolvedValue(false);
    const consume = vi.spyOn(dialogs, 'consume').mockResolvedValue(false);
    const purchase = vi.spyOn(dialogs, 'purchase').mockResolvedValue(false);
    const button = (label: string): HTMLButtonElement | undefined =>
      [...element.querySelectorAll<HTMLButtonElement>('button')].find((b) => text(b) === label);
    element.querySelector<HTMLButtonElement>('.summary__primary')?.click();
    button('Mark as opened')?.click();
    button('Consume…')?.click();
    button('Purchase')?.click();
    element.querySelector<HTMLButtonElement>('.entries__consume')?.click();
    expect(one).toHaveBeenCalledWith(expect.objectContaining({ productId: 3 }));
    expect(opened).toHaveBeenCalledWith(3, expect.any(HTMLButtonElement));
    expect(consume).toHaveBeenCalledWith(3, expect.any(HTMLButtonElement));
    expect(purchase).toHaveBeenCalledWith(3, expect.any(HTMLButtonElement));
    expect(entry).toHaveBeenCalledWith(
      expect.objectContaining({ productId: 3 }),
      expect.objectContaining({ stockId: '6b1d3708d3ca5' }),
    );
  });

  it('adds one unit to the shopping list with Undo', async () => {
    const { element, http, notices } = await open('/stock/3');
    http.route(/shoppinglist\/(add|remove)-product/, () => ({
      kind: 'response',
      response: { status: 204, contentType: '', body: '' },
    }));
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => text(b) === 'Add to shopping list')
      ?.click();
    await vi.waitFor(() => {
      expect(notices.at(-1)?.message).toBe('Added 1 Pot of Greek yoghurt to the shopping list');
    });
    notices.at(-1)?.undo?.();
    await vi.waitFor(() => {
      expect(http.requests.some((r) => r.url.endsWith('remove-product'))).toBe(true);
    });
  });

  it('reports a list add that Grocy refuses', async () => {
    const { element, http, notices } = await open('/stock/3');
    http.route(/shoppinglist\/add-product/, () =>
      json({ error_message: 'Permission missing: SHOPPINGLIST_ITEMS_ADD' }, 403),
    );
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => text(b) === 'Add to shopping list')
      ?.click();
    await vi.waitFor(() => {
      expect(notices.at(-1)?.message).toBe(
        '1 Pot of Greek yoghurt was not added to the shopping list: Permission missing: SHOPPINGLIST_ITEMS_ADD',
      );
    });
  });

  it('uses one column with entry rows and action chips on Android', async () => {
    const { element } = await open('/stock/3', 'android');
    expect(element.querySelector('.product--android')).not.toBeNull();
    expect(element.querySelector('table')).toBeNull();
    expect(text(element.querySelector('.entry__amount'))).toBe('2 Pots');
    expect(text(element.querySelector('.entry__meta'))).toBe('Fridge · $1.50 per Pot');
    expect([...element.querySelectorAll('.summary__chips button')].map((b) => text(b))).toEqual([
      'Consume',
      'Mark as opened',
      'Transfer',
      'Inventory',
      'Add to shopping list',
    ]);
    await expectNoSeriousA11yViolations(element);
  });

  it('undoes the product’s newest booking from its journal and reports a refusal', async () => {
    const { element, http, notices } = await open('/stock/3');
    const undo = element.querySelector<HTMLButtonElement>('.line__undo');
    expect(undo?.getAttribute('aria-label')).toBe('Undo Purchase · 2 Pots of Greek yoghurt');
    http.route(/POST .*\/undo/, () =>
      json({ error_message: 'This transaction was not found or already undone' }, 400),
    );
    undo?.click();
    await vi.waitFor(() => {
      expect(notices.at(-1)?.message).toBe(
        'Undo failed: This transaction was not found or already undone',
      );
    });
    expect(http.requests.some((request) => request.url.includes('/stock/transactions/'))).toBe(
      true,
    );
  });

  it('explains a product that does not exist', async () => {
    const { element } = await open('/stock/99');
    expect(text(element.querySelector('.missing p'))).toBe('This product does not exist in Grocy.');
    expect(element.querySelector('.missing button')).toBeNull();
  });

  it('offers Retry when the product could not be loaded', async () => {
    const http = grocy().route(/GET \/api\/stock\/products\/3$/, () => ({ kind: 'network' }));
    const { element } = await open('/stock/3', 'web', http);
    expect(text(element.querySelector('.missing p'))).toMatch(
      /^This product could not be loaded: /,
    );
    http.route(/GET \/api\/stock\/products\/3$/, () => recordedOutcome(details));
    element.querySelector<HTMLButtonElement>('.missing button')?.click();
    await vi.waitFor(() => {
      expect(element.querySelector('.summary__amount')).not.toBeNull();
    });
  });
});
