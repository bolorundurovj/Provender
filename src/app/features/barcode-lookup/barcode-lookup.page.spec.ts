import type { CdkDragDrop } from '@angular/cdk/drag-drop';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import config from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import grocyNone from '../../../../test/fixtures/grocy/4.7.1/external-lookup-not-found.json';
import opfFound from '../../../../test/fixtures/lookup/opf-found.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import {
  type ConfiguredLookupProvider,
  LookupProvidersStore,
} from '../../core/lookup/lookup-providers.store';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { BarcodeLookupPage } from './barcode-lookup.page';

function setup(platform: UiPlatform = 'web') {
  const http = new FakeHttpPort().respond(recordedOutcome(config));
  const prefs = new Map<string, string>();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: UI_PLATFORM, useValue: platform },
      { provide: HTTP_PORT, useValue: http },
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
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({
              grocy: { baseUrl: 'https://grocy.home.lan', apiKey: 'key' },
              barcodeBuddy: null,
            }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(BarcodeLookupPage);
  fixture.detectChanges();
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return {
    http,
    fixture,
    settle,
    root: fixture.nativeElement as HTMLElement,
    store: TestBed.inject(LookupProvidersStore),
  };
}

describe('BarcodeLookupPage', () => {
  it('shows Grocy server plugin, lists providers in order, and supports toggle, reorder and reset', async () => {
    const { fixture, settle, root, store } = setup('web');
    await settle();

    expect(root.textContent).toContain('Open Food Facts · always checked first');
    expect(root.textContent).toContain('Android only');

    const petToggle = root.querySelector<HTMLInputElement>(
      'input[aria-label="Enable Open Pet Food Facts"]',
    );
    if (!petToggle) throw new Error('Missing pet food toggle');
    petToggle.checked = true;
    petToggle.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(store.providers()[3]?.enabled).toBe(true);

    const moveUp = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Move Open Products Facts up"]',
    );
    moveUp?.click();
    fixture.detectChanges();
    expect(store.providers()[0]?.id).toBe('open-products-facts');

    // Drag-and-drop handler moves item cleanly.
    const page = fixture.componentInstance as unknown as {
      dropped(event: CdkDragDrop<readonly ConfiguredLookupProvider[]>): void;
    };
    const dropEvent: Pick<
      CdkDragDrop<readonly ConfiguredLookupProvider[]>,
      'previousIndex' | 'currentIndex'
    > = {
      previousIndex: 0,
      currentIndex: 2,
    };
    page.dropped(dropEvent as CdkDragDrop<readonly ConfiguredLookupProvider[]>);
    fixture.detectChanges();
    expect(store.providers()[2]?.id).toBe('open-products-facts');

    const reset = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent.trim() === 'Reset defaults',
    );
    reset?.click();
    fixture.detectChanges();
    expect(store.providers()[0]?.id).toBe('open-food-facts');
    expect(store.providers()[3]?.enabled).toBe(false);
  });

  it('switches scanner lookup mode and tests a barcode with attempt trace', async () => {
    const { http, settle, root, store } = setup('web');
    await settle();

    const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="lookupMode"]')];
    radios[1]?.click();
    await settle();
    expect(store.lookupMode()).toBe('grocy');
    radios[0]?.click();
    await settle();
    expect(store.lookupMode()).toBe('provender');

    http.respond(recordedOutcome(grocyNone), recordedOutcome(config), recordedOutcome(opfFound));
    const input = root.querySelector<HTMLInputElement>('#test-barcode');
    if (!input) throw new Error('Missing test barcode input');
    input.value = '61534049';
    root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();

    expect(root.textContent).toContain('nirvana premium water');
    expect(root.textContent).toContain('Matched via Open Products Facts');
    expect(root.textContent).toContain('Already checked by Grocy');
  });

  it('hides the Android-only badge on Android and shows no-match summary when lookup misses', async () => {
    const { http, settle, root, store } = setup('android');
    await settle();
    expect(root.querySelector('.badge--warn')).toBeNull();

    store.setLookupMode('grocy');
    http.respond(recordedOutcome(grocyNone), recordedOutcome(config));
    const input = root.querySelector<HTMLInputElement>('#test-barcode');
    if (!input) throw new Error('Missing test barcode input');
    input.value = '0000000000017';
    root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(root.textContent).toContain('No match for 0000000000017');
  });
});
