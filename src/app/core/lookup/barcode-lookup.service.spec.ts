import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import config from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import grocyFound from '../../../../test/fixtures/grocy/4.7.1/external-lookup-unknown.json';
import grocyNone from '../../../../test/fixtures/grocy/4.7.1/external-lookup-not-found.json';
import offFound from '../../../../test/fixtures/lookup/off-found.json';
import opfFound from '../../../../test/fixtures/lookup/opf-found.json';
import opfNotFound from '../../../../test/fixtures/lookup/opf-not-found.json';
import obfFound from '../../../../test/fixtures/lookup/obf-found.json';
import upcFound from '../../../../test/fixtures/lookup/upcitemdb-found.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { PREFERENCE_STORE, type PreferenceStore } from '../../platform/storage/preference-store';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { BarcodeLookupService } from './barcode-lookup.service';
import { LookupProvidersStore } from './lookup-providers.store';

function setup(platform: UiPlatform = 'web') {
  const http = new FakeHttpPort();
  const data = new Map<string, string>();
  const preferences: PreferenceStore = {
    get: (k) => data.get(k) ?? null,
    set: (k, v) => {
      data.set(k, v);
    },
    remove: (k) => {
      data.delete(k);
    },
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: HTTP_PORT, useValue: http },
      { provide: UI_PLATFORM, useValue: platform },
      { provide: PREFERENCE_STORE, useValue: preferences },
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
  return {
    http,
    service: TestBed.inject(BarcodeLookupService),
    store: TestBed.inject(LookupProvidersStore),
  };
}

describe('BarcodeLookupService', () => {
  it('returns Grocy match first without querying fallback providers', async () => {
    const { http, service } = setup('web');
    http.respond(recordedOutcome(grocyFound), recordedOutcome(config));

    const result = await service.lookup('5201054017135');
    expect(result.origin).toBe('grocy');
    expect(result.source).toBe('Open Food Facts');
    expect(result.note).toBe('Matched via Grocy (Open Food Facts)');
    expect(result.match?.name).toBe('Total 5%');
    expect(http.requests).toHaveLength(2);
  });

  it('falls back in configured order on clean Grocy miss, skipping duplicate OFF and web-blocked UPCitemdb', async () => {
    const { http, service } = setup('web');
    http.respond(
      recordedOutcome(grocyNone),
      recordedOutcome(config),
      recordedOutcome(opfNotFound),
      recordedOutcome(obfFound),
    );
    const progress = vi.fn<(label: string) => void>();

    const result = await service.lookup('3600550964707', { onProgress: progress });
    expect(result.origin).toBe('fallback');
    expect(result.source).toBe('Open Beauty Facts');
    expect(result.note).toBe('Matched via Open Beauty Facts');
    expect(result.match?.name).toBe('Déodorant Narta homme');
    expect(progress.mock.calls.map((c) => c[0])).toEqual([
      'Grocy',
      'Open Products Facts',
      'Open Beauty Facts',
    ]);
    expect(result.attempts).toEqual([
      { id: 'grocy', name: 'Grocy (Open Food Facts)', status: 'not-found' },
      {
        id: 'open-food-facts',
        name: 'Open Food Facts',
        status: 'skipped',
        detail: 'Already checked by Grocy',
      },
      { id: 'open-products-facts', name: 'Open Products Facts', status: 'not-found' },
      { id: 'open-beauty-facts', name: 'Open Beauty Facts', status: 'matched' },
    ]);
  });

  it('queries OFF when Grocy has no lookup plugin enabled, and queries UPCitemdb on Android', async () => {
    const { http, service, store } = setup('android');
    const noPluginConfig = {
      ...config,
      response: {
        ...config.response,
        body: { ...config.response.body, STOCK_BARCODE_LOOKUP_PLUGIN: '' },
      },
    };
    http.respond(
      recordedOutcome(grocyNone),
      recordedOutcome(noPluginConfig),
      recordedOutcome(offFound),
    );
    const offResult = await service.lookup('3017624010701');
    expect(offResult.origin).toBe('fallback');
    expect(offResult.source).toBe('Open Food Facts');

    store.setEnabled('open-food-facts', false);
    store.setEnabled('open-products-facts', false);
    store.setEnabled('open-beauty-facts', false);
    http.respond({ kind: 'network' }, recordedOutcome(noPluginConfig), recordedOutcome(upcFound));
    const upcResult = await service.lookup('3017624010701');
    expect(upcResult.origin).toBe('fallback');
    expect(upcResult.source).toBe('UPCitemdb');
    expect(upcResult.note).toBe('Matched via UPCitemdb');
  });

  it('skips all direct fallback calls in Grocy-only mode', async () => {
    const { http, service, store } = setup('android');
    store.setLookupMode('grocy');
    http.respond(recordedOutcome(grocyNone), recordedOutcome(config));

    const result = await service.lookup('61534049');
    expect(result.match).toBeNull();
    expect(result.origin).toBeNull();
    expect(http.requests).toHaveLength(2);
  });

  it('continues past errors and records web-skipped UPCitemdb when all providers miss', async () => {
    const { http, service } = setup('web');
    http.respond(
      recordedOutcome(grocyNone),
      recordedOutcome(config),
      { kind: 'network' },
      recordedOutcome(opfNotFound),
    );

    const result = await service.lookup('4015400557944');
    expect(result.match).toBeNull();
    expect(result.attempts.find((a) => a.id === 'open-products-facts')?.status).toBe('error');
    expect(result.attempts.find((a) => a.id === 'upc-item-db')).toEqual({
      id: 'upc-item-db',
      name: 'UPCitemdb',
      status: 'skipped',
      detail: 'Android only (browser CORS)',
    });
  });

  it('aborts cleanly when signal is already cancelled', async () => {
    const { http, service } = setup('web');
    http.respond(recordedOutcome(grocyNone), recordedOutcome(config), recordedOutcome(opfFound));
    const controller = new AbortController();
    controller.abort();
    const result = await service.lookup('61534049', { signal: controller.signal });
    expect(result.match).toBeNull();
  });
});
