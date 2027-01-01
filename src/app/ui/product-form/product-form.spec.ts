import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import add from '../../../../test/fixtures/grocy/4.7.1/booking-add.json';
import systemConfig from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import { type RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { json, productRoutes } from '../../../testing/product-routes';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { type Notification, NOTIFIER } from '../../core/notifications/notifier';
import { PRODUCT_DRAFT_KEY, productDraftKey } from '../../core/products/product-drafts';
import { type HttpOutcome, type HttpRequest } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { OverlayService } from '../overlay/overlay.service';
import { ProductFormDialogs } from './product-form-dialogs.service';

const rejected = (message: string): HttpOutcome => ({
  kind: 'response',
  response: {
    status: 400,
    contentType: 'application/json',
    body: JSON.stringify({ error_message: message }),
  },
});

function setup(platform: UiPlatform = 'web', http: RoutedHttpPort = productRoutes()) {
  http.route(/POST .*objects\/product_groups$/, () => json({ created_object_id: '8' }));
  http.route(/GET .*volatile/, () =>
    json({ due_products: [], overdue_products: [], expired_products: [], missing_products: [] }),
  );
  http.route(/GET .*user\/settings/, () => json({ value: 5 }));
  http.route(/GET .*system\/config/, () => recordedOutcome(systemConfig));
  http.route(/GET .*\/api\/stock$/, () => json([]));
  const notices: Notification[] = [];
  const stored = new Map<string, string>();
  TestBed.configureTestingModule({
    providers: [
      { provide: HTTP_PORT, useValue: http },
      { provide: UI_PLATFORM, useValue: platform },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 12, 13) },
      { provide: NOTIFIER, useValue: { show: (n: Notification) => notices.push(n) } },
      {
        provide: PREFERENCE_STORE,
        useValue: {
          get: (key: string) => stored.get(key) ?? null,
          set: (key: string, value: string) => stored.set(key, value),
          remove: (key: string) => stored.delete(key),
        },
      },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  return { http, notices, stored, dialogs: TestBed.inject(ProductFormDialogs) };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const panels = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('pv-overlay-panel')];
const form = (): HTMLElement | undefined =>
  panels().find((panel) => panel.querySelector('pv-product-form'));
const top = (): HTMLElement | undefined => panels().at(-1);
const byText = (root: HTMLElement | undefined, text: string): HTMLButtonElement | undefined =>
  [...(root?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (button) => button.textContent.trim() === text,
  );
const nameInput = (): HTMLInputElement | null | undefined =>
  form()?.querySelector<HTMLInputElement>('pv-text-field input');
const calls = (http: RoutedHttpPort, pattern: RegExp): HttpRequest[] =>
  http.requests.filter((request) => pattern.test(`${request.method} ${request.url}`));
const body = (request: HttpRequest | undefined): unknown =>
  request?.body?.type === 'json' ? request.body.value : undefined;

function type(input: HTMLInputElement | null | undefined, value: string): void {
  if (input) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function click(button: HTMLElement | undefined): void {
  if (!button) throw new Error('button not found');
  button.click();
}

afterEach(() => {
  while (TestBed.inject(OverlayService).closeTop()) {
    // close panels a failing test left open
  }
});

describe('Product form', () => {
  it('opens as the wide drawer with defaults and Save disabled until there is a name', async () => {
    const { dialogs } = setup();
    void dialogs.create();
    await settle();
    const root = form();
    expect(root?.classList).toContain('panel--wide-drawer');
    expect(root?.querySelector('h2')?.textContent.trim()).toBe('New product');
    expect(root?.querySelector('.pf__draft')?.textContent).toBe('Draft saved on this device');
    expect(byText(root, 'Fridge')?.getAttribute('aria-pressed')).toBe('true');
    expect(byText(root, 'Piece')?.getAttribute('aria-pressed')).toBe('true');
    expect(root?.querySelector('.pf__picker')?.textContent).toContain('Choose a product group');
    expect(byText(root, 'Save and purchase 1 Piece')?.disabled).toBe(true);
    type(nameInput(), 'Oat drink');
    await settle();
    expect(byText(root, 'Save and purchase 1 Piece')?.disabled).toBe(false);
    expect(root?.querySelector('.pf__purchase .pf__hint')?.textContent).toContain(
      'into Fridge, due',
    );
    await expectNoSeriousA11yViolations(root ?? document.body);
  });

  it('creates a product group in place in two interactions and keeps the other values (W5)', async () => {
    const { dialogs, http } = setup();
    void dialogs.create();
    await settle();
    type(nameInput(), 'Oat drink');
    await settle();
    click(byText(form(), 'Pantry'));
    click(byText(form(), 'Pack'));
    await settle();
    click(form()?.querySelector<HTMLElement>('.pf__picker') ?? undefined);
    await settle();
    type(top()?.querySelector<HTMLInputElement>('#selector-search'), 'Drinks');
    await settle();
    click(byText(top(), 'Create “Drinks”'));
    await settle();
    const root = form();
    expect(panels()).toHaveLength(1);
    expect(root?.querySelector('.pf__picker')?.textContent).toContain('Drinks');
    expect(root?.querySelector('.pf__new-badge')?.textContent).toBe('New');
    expect(nameInput()?.value).toBe('Oat drink');
    expect(byText(root, 'Pantry')?.getAttribute('aria-pressed')).toBe('true');
    expect(byText(root, 'Pack')?.getAttribute('aria-pressed')).toBe('true');
    expect(body(calls(http, /POST .*product_groups$/)[0])).toEqual({ name: 'Drinks' });
  });

  it('buys at a new store for a typed price', async () => {
    const http = productRoutes().route(/POST .*objects\/shopping_locations$/, () =>
      json({ created_object_id: '9' }),
    );
    const { dialogs } = setup('web', http);
    const saved = dialogs.create();
    await settle();
    type(nameInput(), 'Oat drink');
    await settle();
    const storePicker = () => form()?.querySelectorAll<HTMLElement>('.pf__picker')[1];
    expect(storePicker()?.textContent).toContain('No store');
    click(storePicker());
    await settle();
    click(byText(top(), 'New store'));
    await settle();
    type(top()?.querySelector<HTMLInputElement>('input'), 'Corner shop');
    await settle();
    click(top()?.querySelector<HTMLElement>('button[type="submit"]') ?? undefined);
    await settle();
    expect(storePicker()?.textContent).toContain('Corner shop');
    type(form()?.querySelector<HTMLInputElement>('pv-text-field input[type="number"]'), '2.5');
    await settle();
    click(byText(form(), 'Save and purchase 1 Piece'));
    await settle();
    expect(await saved).toMatchObject({ productId: 7 });
    expect(body(calls(http, /POST .*shopping_locations$/)[0])).toMatchObject({
      name: 'Corner shop',
    });
    expect(body(calls(http, /POST .*objects\/products$/)[0])).toMatchObject({
      shopping_location_id: 9,
    });
    expect(body(calls(http, /stock\/products\/7\/add$/)[0])).toMatchObject({
      price: 2.5,
      shopping_location_id: 9,
    });
  });

  it('shows the purchase failure and retries only the purchase', async () => {
    let fail = true;
    const http = productRoutes().route(/POST .*stock\/products\/7\/add$/, () =>
      fail ? rejected('Amount must be positive') : recordedOutcome(add),
    );
    const { dialogs, notices, stored } = setup('web', http);
    const saved = dialogs.create();
    await settle();
    type(nameInput(), 'Oat drink');
    await settle();
    click(byText(form(), 'Save and purchase 1 Piece'));
    await settle();
    const saving = top();
    expect(saving?.querySelector('h2')?.textContent.trim()).toBe('Purchase not saved');
    expect(saving?.querySelector('[role="alert"]')?.textContent).toContain(
      'The product was saved. Only the purchase failed (Amount must be positive)',
    );
    expect(byText(saving, 'Purchase later')).toBeDefined();
    fail = false;
    click(byText(saving, 'Retry purchase'));
    await settle();
    expect(await saved).toEqual({
      productId: 7,
      name: 'Oat drink',
      purchase: { amount: '1 Piece', transactionId: expect.any(String) as string },
    });
    expect(calls(http, /POST .*objects\/products$/)).toHaveLength(1);
    expect(calls(http, /stock\/products\/7\/add$/)).toHaveLength(2);
    expect(notices.at(-1)?.message).toBe('Oat drink created and 1 Piece added to stock');
    expect(notices.at(-1)?.undo).toBeDefined();
    expect(stored.has(PRODUCT_DRAFT_KEY)).toBe(false);
    expect(panels()).toHaveLength(0);
  });

  it('books Purchase now with a picked due date, following default due days until then', async () => {
    const http = productRoutes().route(/POST .*stock\/products\/7\/add$/, () =>
      recordedOutcome(add),
    );
    const { dialogs, stored } = setup('web', http);
    const saved = dialogs.create();
    await settle();
    type(nameInput(), 'Oat drink');
    await settle();
    const due = (): HTMLInputElement | null | undefined =>
      form()?.querySelector<HTMLInputElement>('input[type="date"]');
    expect(due()?.value).toBe('2026-12-19');
    click(
      form()?.querySelector<HTMLElement>('[aria-label="Increase Default due days"]') ?? undefined,
    );
    await settle();
    expect(due()?.value).toBe('2026-12-20');
    type(due(), '2027-01-05');
    await settle();
    expect(form()?.querySelector('.pf__purchase .pf__hint')?.textContent).toContain(
      'into Fridge, due',
    );
    expect(JSON.parse(stored.get(PRODUCT_DRAFT_KEY) ?? '{}')).toMatchObject({
      purchaseDueDate: '2027-01-05',
    });
    click(
      form()?.querySelector<HTMLElement>('[aria-label="Increase Default due days"]') ?? undefined,
    );
    await settle();
    expect(due()?.value).toBe('2027-01-05');
    for (let i = 0; i < 10; i += 1) {
      click(
        form()?.querySelector<HTMLElement>('[aria-label="Decrease Default due days"]') ?? undefined,
      );
    }
    await settle();
    expect(due()).toBeNull();
    for (let i = 0; i < 2; i += 1) {
      click(
        form()?.querySelector<HTMLElement>('[aria-label="Increase Default due days"]') ?? undefined,
      );
    }
    await settle();
    expect(due()?.value).toBe('2027-01-05');
    click(byText(form(), 'Save and purchase 1 Piece'));
    await settle();
    expect(await saved).toMatchObject({
      productId: 7,
      purchase: { transactionId: expect.any(String) as string },
    });
    expect(body(calls(http, /stock\/products\/7\/add$/)[0])).toMatchObject({
      best_before_date: '2027-01-05',
    });
  });

  it('saves without the purchase when it is left for later', async () => {
    const http = productRoutes().route(/POST .*stock\/products\/7\/add$/, () => ({
      kind: 'network',
    }));
    http.route(/GET .*objects\/stock_log/, () => ({ kind: 'network' }));
    const { dialogs, notices } = setup('web', http);
    const saved = dialogs.create();
    await settle();
    type(nameInput(), 'Oat drink');
    await settle();
    click(byText(form(), 'Save and purchase 1 Piece'));
    await settle();
    expect(top()?.querySelector('[role="alert"]')?.textContent).toContain(
      'the server did not respond',
    );
    click(byText(top(), 'Purchase later'));
    await settle();
    expect(await saved).toEqual({ productId: 7, name: 'Oat drink', purchase: null });
    expect(notices.at(-1)?.message).toBe('Oat drink created');
  });

  it('keeps the form open when the product was not created and saves once on retry', async () => {
    let fail = true;
    const http = productRoutes().route(/POST .*objects\/products$/, () =>
      fail ? rejected('UNIQUE constraint failed') : json({ created_object_id: '7' }),
    );
    const { dialogs } = setup('web', http);
    void dialogs.create();
    await settle();
    type(nameInput(), 'Oat drink');
    await settle();
    click(form()?.querySelector<HTMLElement>('.pf__buy input') ?? undefined);
    await settle();
    click(byText(form(), 'Save product'));
    await settle();
    expect(top()?.querySelector('[role="alert"]')?.textContent).toContain('Create product');
    click(byText(top(), 'Close'));
    await settle();
    expect(form()).toBeDefined();
    fail = false;
    click(byText(form(), 'Save product'));
    await settle();
    expect(form()).toBeUndefined();
    expect(calls(http, /POST .*objects\/products$/)).toHaveLength(2);
    expect(calls(http, /stock\/products\/7\/add$/)).toHaveLength(0);
  });

  it('restores the web draft when the form opens again and drops it on Cancel', async () => {
    const { dialogs, stored } = setup();
    void dialogs.create();
    await settle();
    type(nameInput(), 'Oat drink');
    await settle();
    expect(JSON.parse(stored.get(PRODUCT_DRAFT_KEY) ?? '{}')).toMatchObject({ name: 'Oat drink' });
    TestBed.inject(OverlayService).closeTop();
    await settle();
    void dialogs.create();
    await settle();
    expect(nameInput()?.value).toBe('Oat drink');
    click(byText(form(), 'Cancel'));
    await settle();
    expect(stored.has(PRODUCT_DRAFT_KEY)).toBe(false);
  });

  it('saves and restores an edit draft for that product and drops it on Cancel', async () => {
    const { dialogs, stored } = setup();
    void dialogs.edit(3);
    await settle();
    const root = form();
    expect(root?.querySelector('h2')?.textContent.trim()).toBe('Edit product');
    expect(root?.querySelector('.pf__draft')?.textContent).toBe('Draft saved on this device');
    stored.set(productDraftKey(4), 'other draft');
    type(nameInput(), 'Edited yoghurt');
    await settle();
    expect(JSON.parse(stored.get(productDraftKey(3)) ?? '{}')).toMatchObject({
      name: 'Edited yoghurt',
    });
    TestBed.inject(OverlayService).closeTop();
    await settle();
    void dialogs.edit(3);
    await settle();
    expect(nameInput()?.value).toBe('Edited yoghurt');
    click(byText(form(), 'Cancel'));
    await settle();
    expect(stored.has(productDraftKey(3))).toBe(false);
    expect(stored.get(productDraftKey(4))).toBe('other draft');
  });

  it('adds a typed barcode and saves it after the product', async () => {
    const { dialogs, http } = setup();
    void dialogs.create();
    await settle();
    type(nameInput(), 'Oat drink');
    await settle();
    const barcode = form()?.querySelectorAll<HTMLInputElement>('pv-text-field input')[1];
    type(barcode, '7310865004703');
    barcode?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(form()?.querySelector('.pf__code')?.textContent).toBe('7310865004703');
    click(byText(form(), 'Save and purchase 1 Piece'));
    await settle();
    expect(body(calls(http, /POST .*product_barcodes$/)[0])).toEqual({
      product_id: 7,
      barcode: '7310865004703',
    });
  });

  it('edits a product without Purchase now and confirms with Product saved', async () => {
    const { dialogs, http, notices } = setup();
    const saved = dialogs.edit(3);
    await settle();
    const root = form();
    expect(root?.querySelector('h2')?.textContent.trim()).toBe('Edit product');
    expect(root?.querySelector('.pf__draft')?.textContent).toBe('Draft saved on this device');
    expect(root?.querySelector('pv-switch, .pf__buy')).toBeNull();
    click(byText(root, 'Save changes'));
    await settle();
    expect(await saved).toMatchObject({ productId: 3, purchase: null });
    expect(calls(http, /PUT .*objects\/products\/3$/)).toHaveLength(1);
    expect(notices.at(-1)?.message).toBe('Product saved');
  });

  it('tells why the form could not be opened', async () => {
    const http = productRoutes().route(/GET .*objects\/locations/, () => ({ kind: 'network' }));
    const { dialogs, notices } = setup('web', http);
    expect(await dialogs.edit(3)).toBeNull();
    expect(notices[0]?.message).toBe('Edit product could not be opened: Network');
  });

  it('opens full screen on Android with scanned barcodes and no draft', async () => {
    const { dialogs, stored } = setup('android');
    void dialogs.create(null, { name: 'Oat drink', barcodes: ['7310865004703'] });
    await settle();
    const root = form();
    expect(root?.classList).toContain('panel--fullscreen');
    expect(root?.querySelector('.pf__draft')).toBeNull();
    expect(nameInput()?.value).toBe('Oat drink');
    expect(root?.querySelector('.pf__barcode')?.textContent).toContain('From the scan');
    expect(byText(root, 'Save')?.disabled).toBe(false);
    click(byText(root, 'Scan or enter a barcode'));
    await settle();
    expect(
      root?.querySelectorAll('pv-text-field input:not([type="date"]):not([type="number"])'),
    ).toHaveLength(2);
    expect(stored.size).toBe(0);
    await expectNoSeriousA11yViolations(root ?? document.body);
  });

  it('creates a location and a quantity unit in place and selects them', async () => {
    const http = productRoutes()
      .route(/POST .*objects\/locations$/, () => json({ created_object_id: '9' }))
      .route(/POST .*objects\/quantity_units$/, () => json({ created_object_id: '10' }));
    const { dialogs } = setup('web', http);
    void dialogs.create();
    await settle();
    type(nameInput(), 'Oat drink');
    await settle();
    click(byText(form(), 'New location'));
    await settle();
    type(top()?.querySelector<HTMLInputElement>('input'), 'Cellar');
    await settle();
    click(byText(top(), 'Create'));
    await settle();
    expect(byText(form(), 'Cellar')?.getAttribute('aria-pressed')).toBe('true');
    click(byText(form(), 'New quantity unit'));
    await settle();
    type(top()?.querySelector<HTMLInputElement>('input'), 'Carton');
    await settle();
    click(byText(top(), 'Create'));
    await settle();
    expect(byText(form(), 'Carton')?.getAttribute('aria-pressed')).toBe('true');
    expect(nameInput()?.value).toBe('Oat drink');
    click(byText(form(), 'New location'));
    await settle();
    click(byText(top(), 'Cancel'));
    await settle();
    expect(byText(form(), 'Cellar')?.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('Product form duplicate barcodes', () => {
  const owned = (): RoutedHttpPort =>
    productRoutes().route(/GET .*objects\/product_barcodes\?/, () =>
      json([
        {
          id: 12,
          product_id: 3,
          barcode: '555',
          qu_id: null,
          amount: null,
          shopping_location_id: null,
          note: null,
        },
      ]),
    );

  async function enterBarcode(code: string): Promise<void> {
    const barcode = form()?.querySelectorAll<HTMLInputElement>('pv-text-field input')[1];
    type(barcode, code);
    barcode?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
  }

  it('warns that the barcode belongs to another product and moves it on request', async () => {
    const { dialogs, http } = setup('web', owned());
    void dialogs.create();
    await settle();
    type(nameInput(), 'Fage Total 0%');
    await settle();
    await enterBarcode('555');
    const card = form()?.querySelector('.pf__duplicate');
    expect(card?.querySelector('b')?.textContent).toBe('This barcode belongs to Greek yoghurt');
    expect(card?.textContent).toContain(
      'You are creating “Fage Total 0%”. In Grocy a barcode can belong to only one product.',
    );
    expect(form()?.querySelector('.pf__code')).toBeNull();
    click(byText(form(), 'Move the barcode to this product'));
    await settle();
    expect(form()?.querySelector('.pf__duplicate')).toBeNull();
    expect(form()?.querySelector('.pf__barcode')?.textContent).toContain(
      'Moved from Greek yoghurt',
    );
    click(byText(form(), 'Save and purchase 1 Piece'));
    await settle();
    expect(body(calls(http, /PUT .*product_barcodes\/12$/)[0])).toEqual({ product_id: 7 });
    expect(calls(http, /POST .*product_barcodes$/)).toHaveLength(0);
  });

  it('does not save while the choice is open and opens the existing product', async () => {
    const { dialogs, http } = setup('web', owned());
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const saved = dialogs.create();
    await settle();
    type(nameInput(), 'Fage');
    await settle();
    await enterBarcode('555');
    click(byText(form(), 'Save and purchase 1 Piece'));
    await settle();
    expect(calls(http, /POST .*objects\/products$/)).toHaveLength(0);
    click(byText(form(), 'Open Greek yoghurt'));
    await settle();
    expect(await saved).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/stock', 3]);
  });

  it('holds back a scanned barcode that belongs to another product', async () => {
    const { dialogs } = setup('android', owned());
    void dialogs.create(null, { barcodes: ['555'] });
    await settle();
    expect(form()?.querySelector('.pf__duplicate')?.textContent).toContain(
      'You are creating a new product.',
    );
    expect(form()?.querySelector('.pf__code')).toBeNull();
  });
});
