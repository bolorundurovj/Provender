import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';
import config from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import grocyNone from '../../../../test/fixtures/grocy/4.7.1/external-lookup-not-found.json';
import opfFound from '../../../../test/fixtures/lookup/opf-found.json';
import { IMPORT_PICTURE } from '../../platform/product-picture';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import known from '../../../../test/fixtures/grocy/4.7.1/stock-by-barcode.json';
import unknown from '../../../../test/fixtures/grocy/4.7.1/stock-by-barcode-unknown.json';
import lookup from '../../../../test/fixtures/grocy/4.7.1/external-lookup-unknown.json';
import shops from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-locations.json';
import products from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { LookupProvidersStore } from '../../core/lookup/lookup-providers.store';
import { NOTIFIER } from '../../core/notifications/notifier';
import { ShoppingListActions } from '../../core/shopping/shopping-list-actions';
import { StockStore } from '../../core/stock/stock.store';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { PageActions } from '../../core/navigation/page-actions.service';
import {
  type CameraDevice,
  CAMERA_LIST,
  type Torch,
  WEB_CAMERA,
} from '../../platform/scanner/web-camera';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { CreateInPlace } from '../../ui/create/create-in-place.service';
import { TransactionDialogs } from '../../ui/transaction/transaction-dialogs.service';
import { ScanSession } from './scan-session';
import { ScanPage } from './scan.page';

function setup(
  platform: UiPlatform = 'web',
  saved: Record<string, string> = {},
  devices: CameraDevice[] = [],
) {
  const http = new FakeHttpPort().respond(recordedOutcome(shops));
  const create = vi.fn().mockResolvedValue(null),
    linkBarcode = vi.fn().mockResolvedValue({ productId: 1 });
  const inventory = vi.fn().mockResolvedValue(true);
  const select = vi.fn();
  const stop = vi.fn();
  const prefs = new Map<string, string>(Object.entries(saved));
  const list = vi.fn<() => Promise<CameraDevice[]>>().mockResolvedValue(devices);
  const camera = vi
    .fn<
      (
        video: HTMLVideoElement,
        receive: (code: string) => void,
        failed: () => void,
        options?: { cameraId?: string; opened?: (torch: Torch | null) => void },
      ) => () => void
    >()
    .mockReturnValue(stop);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: UI_PLATFORM, useValue: platform },
      {
        provide: PREFERENCE_STORE,
        useValue: {
          get: (k: string) => prefs.get(k) ?? null,
          set: (k: string, v: string) => {
            prefs.set(k, v);
          },
          remove: (k: string) => {
            prefs.delete(k);
          },
        },
      },
      {
        provide: IMPORT_PICTURE,
        useValue: vi
          .fn()
          .mockResolvedValue({ filename: 'test.jpg', mime: 'image/jpeg', base64: '/9j/' }),
      },
      { provide: HTTP_PORT, useValue: http },
      { provide: NOTIFIER, useValue: { show: vi.fn() } },
      { provide: ShoppingListActions, useValue: { add: vi.fn().mockResolvedValue({ ok: true }) } },
      { provide: StockStore, useValue: { currency: () => null, locations: () => new Map() } },
      { provide: TransactionDialogs, useValue: { inventory } },
      { provide: ProductFormDialogs, useValue: { create, linkBarcode } },
      { provide: CreateInPlace, useValue: { select } },
      { provide: WEB_CAMERA, useValue: camera },
      { provide: CAMERA_LIST, useValue: list },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ScanPage);
  fixture.detectChanges();
  const s = fixture.debugElement.injector.get(ScanSession);
  const lookupStore = TestBed.inject(LookupProvidersStore);
  const root = fixture.nativeElement as HTMLElement;
  const click = (selector: string) => {
    const button = root.querySelector<HTMLButtonElement>(selector);
    if (!button) throw new Error(selector);
    button.click();
  };
  return {
    http,
    fixture,
    root,
    s,
    lookupStore,
    click,
    create,
    linkBarcode,
    camera,
    stop,
    inventory,
    list,
    prefs,
    select,
  };
}

describe('Scan page', () => {
  it('offers the recorded lookup and passes the barcode and source note to either product form', async () => {
    const { http, fixture, root, click, create, linkBarcode } = setup();
    http.respond(...[unknown, lookup, config, products].map(recordedOutcome));
    const field = root.querySelector('input');
    if (!field) throw new Error('Missing barcode field');
    field.value = '5201054017135';
    root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('Total 5%');
    expect(root.textContent.replace(/\s+/g, ' ')).toContain(
      'Found by the Grocy plugin (Open Food Facts) · source saved in the barcode note',
    );
    click('.actions button');
    expect(create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'Total 5%', barcodes: ['5201054017135'] }),
      expect.objectContaining({ filename: 'test.jpg' }),
      { '5201054017135': 'Matched via Grocy (Open Food Facts)' },
    );
    click('.actions button:nth-child(2)');
    await fixture.whenStable();
    fixture.detectChanges();
    const select = root.querySelector('select');
    if (!select) throw new Error('Missing product list');
    select.value = '1';
    select.dispatchEvent(new Event('change'));
    expect(linkBarcode).toHaveBeenCalledWith(
      1,
      '5201054017135',
      select,
      'Matched via Grocy (Open Food Facts)',
    );
  });

  it('falls back to Provender providers when Grocy misses and stores the provider note', async () => {
    const { http, fixture, root, click, create } = setup();
    http.respond(...[unknown, grocyNone, config, opfFound].map(recordedOutcome));
    const field = root.querySelector('input');
    if (!field) throw new Error('Missing barcode field');
    field.value = '61534049';
    root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('Found by Open Products Facts');
    expect(root.textContent).toContain('nirvana premium water');
    click('.actions button');
    expect(create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: 'nirvana premium water', barcodes: ['61534049'] }),
      null,
      { '61534049': 'Matched via Open Products Facts' },
    );
  });

  it('adds a product created and purchased from a scan to the history', async () => {
    const { http, fixture, root, click, create, s } = setup();
    create.mockResolvedValue({
      productId: 9,
      name: 'nirvana premium water',
      purchase: { amount: '1 Piece', transactionId: 'tx-9' },
    });
    http.respond(...[unknown, grocyNone, config, opfFound].map(recordedOutcome));
    const field = root.querySelector('input');
    if (!field) throw new Error('Missing barcode field');
    field.value = '61534049';
    root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    click('.actions button');
    await fixture.whenStable();
    expect(s.history().map(({ text, via }) => [text, via])).toEqual([
      ['New product · nirvana premium water', 'Purchased 1 Piece'],
    ]);
    const undo = vi.spyOn(TestBed.inject(TransactionCoordinator), 'undoTransaction');
    undo.mockResolvedValue({ ok: true });
    const entry = s.history()[0];
    if (!entry) throw new Error('Missing history entry');
    await s.undo(entry);
    expect(undo).toHaveBeenCalledWith('tx-9', 9);
    expect(s.history()).toEqual([]);
  });

  it('keeps the history empty when a product is created without a purchase', async () => {
    const { http, fixture, root, click, create, s } = setup();
    create.mockResolvedValue({ productId: 9, name: 'nirvana premium water', purchase: null });
    http.respond(...[unknown, grocyNone, config, opfFound].map(recordedOutcome));
    const field = root.querySelector('input');
    if (!field) throw new Error('Missing barcode field');
    field.value = '61534049';
    root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    click('.actions button');
    await fixture.whenStable();
    expect(s.history()).toEqual([]);
  });

  it('switches lookup mode between Provender and Grocy', async () => {
    const { http, fixture, root, lookupStore } = setup();
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('.dest button')];
    expect(lookupStore.lookupMode()).toBe('provender');
    buttons[1]?.click();
    fixture.detectChanges();
    expect(lookupStore.lookupMode()).toBe('grocy');
    expect(root.textContent).toContain('Grocy server lookup plugin only');

    http.respond(...[unknown, grocyNone, config].map(recordedOutcome));
    const field = root.querySelector('input');
    if (!field) throw new Error('Missing barcode field');
    field.value = '61534049';
    root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).not.toContain('nirvana premium water');

    // Switching back to Provender re-checks the currently displayed unknown barcode.
    http.respond(...[grocyNone, config, opfFound].map(recordedOutcome));
    buttons[0]?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.textContent).toContain('Found by Open Products Facts');
  });

  it.each(['info', 'inventory', 'purchase', 'list'] as const)(
    'supports %s and releases the camera',
    async (mode) => {
      const { http, fixture, click, camera, stop, inventory, s, root } = setup();
      s.reset(mode);
      s.continuous.set(false);
      http.respond(recordedOutcome(known));
      click('.camera');
      camera.mock.calls[0]?.[1]('4008452011004');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(root.textContent).toContain('Milk');
      if (mode === 'purchase') {
        expect(root.textContent).toContain('Supermarket');
        click('.actions button:nth-child(2)');
      } else {
        click('.actions button');
        await fixture.whenStable();
        if (mode === 'inventory') expect(inventory).toHaveBeenCalledWith(1);
        expect(s.pending()).toBeNull();
      }
      fixture.destroy();
      expect(stop).toHaveBeenCalled();
    },
  );
  it('lets a purchase scan take a due date or never overdue', async () => {
    const { http, fixture, click, camera, s, root } = setup();
    http.respond(recordedOutcome(known));
    click('.camera');
    camera.mock.calls[0]?.[1]('4008452011004');
    await fixture.whenStable();
    fixture.detectChanges();
    const field = root.querySelector<HTMLInputElement>('#scan-due');
    if (!field) throw new Error('Missing due date field');
    expect(root.querySelector('label[for="scan-due"]')?.textContent).toContain('Due date');
    expect(field.value).toBe(s.pending()?.due);
    field.value = '2027-03-01';
    field.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(s.pending()?.due).toBe('2027-03-01');
    click('.due button');
    fixture.detectChanges();
    expect(s.pending()?.due).toBe('2999-12-31');
    expect(field.disabled).toBe(true);
    expect(field.value).toBe('');
    expect(root.querySelector('.due button')?.getAttribute('aria-pressed')).toBe('true');
    click('.due button');
    fixture.detectChanges();
    expect(field.disabled).toBe(false);
    expect(field.value).not.toBe('');
  });
  it('takes a price and picks or creates the store of a purchase', async () => {
    const { http, fixture, s, root, select } = setup();
    await fixture.whenStable();
    http.respond(recordedOutcome(known));
    await s.scan('4008452011004');
    fixture.detectChanges();
    const price = root.querySelector<HTMLInputElement>('#scan-price');
    const text = (selector: string) =>
      root.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim();
    expect(price?.value).toBe('1.50');
    expect(text('.per')).toBe('per Pack · Total 1.50');
    expect(text('.picker')).toBe('Supermarket');
    if (!price) throw new Error('Missing price field');
    price.value = '2.25';
    price.dispatchEvent(new Event('change'));
    s.adjust(1);
    fixture.detectChanges();
    expect(s.pending()?.price).toBe(2.25);
    expect(text('.per')).toBe('per Pack · Total 4.50');
    price.value = '';
    price.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(s.pending()?.price).toBeNull();
    expect(text('.per')).toBe('per Pack');

    select.mockResolvedValueOnce({ id: 4, name: 'Corner shop', created: true });
    root.querySelector<HTMLButtonElement>('.picker')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Store',
        options: [{ id: 1, label: 'Supermarket' }],
        selectedId: 1,
      }),
      root.querySelector('.picker'),
    );
    expect(s.pending()?.storeId).toBe(4);
    expect(text('.picker')).toBe('Corner shop');
    select.mockResolvedValueOnce(null);
    root.querySelector<HTMLButtonElement>('.picker')?.click();
    await fixture.whenStable();
    expect(s.pending()?.storeId).toBe(4);
  });
  it('returns focus to keyboard entry when video is unavailable and allows retry', () => {
    const { click, camera, fixture, root } = setup();
    click('.camera');
    camera.mock.calls[0]?.[2]();
    fixture.detectChanges();
    expect(document.activeElement).toBe(root.querySelector('#barcode'));
    const button = root.querySelector<HTMLButtonElement>('.camera');
    expect(button?.disabled).toBe(false);
    click('.camera');
    expect(camera).toHaveBeenCalledTimes(2);
  });
  it('auto-starts the camera on Android without focusing the keyboard input', () => {
    const { camera, root } = setup('android');
    expect(camera).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(root.querySelector('#barcode'));
  });
  it('puts the torch and manual entry in the Android app bar', async () => {
    const { fixture, root, camera, stop } = setup('android');
    const template = TestBed.inject(PageActions).template();
    if (!template) throw new Error('Missing app bar actions');
    const view = template.createEmbeddedView({});
    const bar = () => {
      view.detectChanges();
      return view.rootNodes.filter((n): n is HTMLButtonElement => n instanceof HTMLButtonElement);
    };
    expect(bar().map((b) => b.getAttribute('aria-label'))).toEqual(['Enter barcode manually']);
    bar()[0]?.click();
    expect(document.activeElement).toBe(root.querySelector('#barcode'));

    const torch = vi
      .fn<Torch>()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error());
    camera.mock.calls[0]?.[3]?.opened?.(torch);
    const [light] = bar();
    expect(light?.getAttribute('aria-label')).toBe('Torch');
    expect(light?.getAttribute('aria-pressed')).toBe('false');
    light?.click();
    await fixture.whenStable();
    expect(torch).toHaveBeenCalledWith(true);
    expect(bar()[0]?.getAttribute('aria-pressed')).toBe('true');
    bar()[0]?.click();
    await fixture.whenStable();
    expect(torch).toHaveBeenLastCalledWith(false);
    expect(bar().map((b) => b.getAttribute('aria-label'))).toEqual(['Enter barcode manually']);

    camera.mock.calls[0]?.[3]?.opened?.(torch);
    expect(bar()).toHaveLength(2);
    root.querySelector<HTMLButtonElement>('.camera')?.click();
    expect(stop).toHaveBeenCalledOnce();
    expect(bar()).toHaveLength(1);
    view.destroy();
  });
  it('offers a camera picker only when several cameras exist and restarts the preview with the chosen one', async () => {
    const { fixture, root, click, camera, stop, list, prefs } = setup();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.camera-picker')).toBeNull();

    const back = { deviceId: 'back', label: 'Camera 1' },
      wide = { deviceId: 'wide', label: 'camera2 2, facing back' };
    list.mockResolvedValueOnce([back, wide]);
    camera.mockImplementationOnce((_video, _receive, _failed, options) => {
      options?.opened?.(null);
      return stop;
    });
    click('.camera');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(camera.mock.calls[0]?.[3]).toMatchObject({ cameraId: '' });
    expect(camera.mock.calls[0]?.[3]?.opened).toBeTypeOf('function');
    const picker = root.querySelector<HTMLSelectElement>('.camera-picker');
    if (!picker) throw new Error('Missing camera picker');
    expect([...picker.options].map((o) => [o.value, o.text])).toEqual([
      ['', 'Automatic'],
      ['back', 'Camera 1'],
      ['wide', 'camera2 2, facing back'],
    ]);
    expect(picker.value).toBe('');

    picker.value = 'wide';
    picker.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(prefs.get('provender.scan.camera')).toBe('wide');
    expect(stop).toHaveBeenCalledOnce();
    expect(camera.mock.calls[1]?.[3]).toMatchObject({ cameraId: 'wide' });
    expect(root.querySelector<HTMLButtonElement>('.camera')?.getAttribute('aria-pressed')).toBe(
      'true',
    );
  });
  it('keeps a saved camera for the next scan and drops it once that camera is gone', async () => {
    const { fixture, root, click, camera, stop, list, prefs } = setup(
      'web',
      { 'provender.scan.camera': 'wide' },
      [
        { deviceId: 'wide', label: 'Ultra-wide' },
        { deviceId: 'back', label: 'Back' },
      ],
    );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(list).toHaveBeenCalledOnce();
    const picker = root.querySelector<HTMLSelectElement>('.camera-picker');
    expect(picker?.value).toBe('wide');
    expect(picker?.selectedOptions[0]?.text).toBe('Ultra-wide');

    list.mockResolvedValueOnce([{ deviceId: 'back', label: 'Back' }]);
    camera.mockImplementationOnce((_video, _receive, _failed, options) => {
      options?.opened?.(null);
      return stop;
    });
    click('.camera');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(camera.mock.calls[0]?.[3]).toMatchObject({ cameraId: 'wide' });
    expect(root.querySelector('.camera-picker')).toBeNull();
    expect(prefs.get('provender.scan.camera')).toBe('');
  });
  it('shows no picker for a single camera', async () => {
    const { fixture, root } = setup('web', {}, [{ deviceId: 'back', label: 'Back' }]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('.camera-picker')).toBeNull();
  });
});
