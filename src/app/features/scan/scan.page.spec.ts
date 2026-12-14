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
import { WEB_CAMERA } from '../../platform/scanner/web-camera';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { TransactionDialogs } from '../../ui/transaction/transaction-dialogs.service';
import { ScanSession } from './scan-session';
import { ScanPage } from './scan.page';

function setup(platform: UiPlatform = 'web') {
  const http = new FakeHttpPort().respond(recordedOutcome(shops));
  const create = vi.fn().mockResolvedValue(null),
    linkBarcode = vi.fn().mockResolvedValue({ productId: 1 });
  const inventory = vi.fn().mockResolvedValue(true);
  const stop = vi.fn();
  const prefs = new Map<string, string>();
  const camera = vi
    .fn<
      (video: HTMLVideoElement, receive: (code: string) => void, failed: () => void) => () => void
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
      { provide: WEB_CAMERA, useValue: camera },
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
      'Found by the Grocy barcode lookup plugin (Open Food Facts)',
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
});
