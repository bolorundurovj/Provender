import { TestBed } from '@angular/core/testing';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { PREFERENCE_STORE, type PreferenceStore } from '../../platform/storage/preference-store';
import {
  LOOKUP_MODE_KEY,
  LOOKUP_PROVIDERS_KEY,
  LookupProvidersStore,
} from './lookup-providers.store';

function memoryStore(initial: Record<string, string> = {}): PreferenceStore & {
  readonly data: Map<string, string>;
} {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    get: (key) => data.get(key) ?? null,
    set: (key, value) => {
      data.set(key, value);
    },
    remove: (key) => {
      data.delete(key);
    },
  };
}

function setup(platform: UiPlatform = 'web', initial: Record<string, string> = {}) {
  const preferences = memoryStore(initial);
  TestBed.configureTestingModule({
    providers: [
      { provide: UI_PLATFORM, useValue: platform },
      { provide: PREFERENCE_STORE, useValue: preferences },
    ],
  });
  return { preferences, store: TestBed.inject(LookupProvidersStore) };
}

describe('LookupProvidersStore', () => {
  it('loads default priority order, enables OFF/OPF/OBF on web and marks UPCitemdb unavailable on web', () => {
    const { store } = setup('web');
    expect(store.lookupMode()).toBe('provender');
    expect(store.providers().map((p) => [p.id, p.enabled, p.available])).toEqual([
      ['open-food-facts', true, true],
      ['open-products-facts', true, true],
      ['open-beauty-facts', true, true],
      ['open-pet-food-facts', false, true],
      ['upc-item-db', true, false],
    ]);
    expect(store.enabledProviders().map((p) => p.id)).toEqual([
      'open-food-facts',
      'open-products-facts',
      'open-beauty-facts',
    ]);
  });

  it('marks UPCitemdb available on Android', () => {
    const { store } = setup('android');
    expect(store.enabledProviders().map((p) => p.id)).toEqual([
      'open-food-facts',
      'open-products-facts',
      'open-beauty-facts',
      'upc-item-db',
    ]);
  });

  it('persists toggles, reordering, lookup mode and resets to defaults', () => {
    const { preferences, store } = setup('android');
    store.setEnabled('open-pet-food-facts', true);
    store.move(3, 0);
    store.move(0, 0);
    store.move(-1, 2);
    store.setLookupMode('grocy');

    expect(store.providers()[0]?.id).toBe('open-pet-food-facts');
    expect(store.providers()[0]?.enabled).toBe(true);
    expect(store.lookupMode()).toBe('grocy');
    expect(preferences.data.get(LOOKUP_MODE_KEY)).toBe('grocy');
    expect(preferences.data.get(LOOKUP_PROVIDERS_KEY)).toContain('open-pet-food-facts');

    store.resetDefaults();
    expect(store.providers().map((p) => p.id)).toEqual([
      'open-food-facts',
      'open-products-facts',
      'open-beauty-facts',
      'open-pet-food-facts',
      'upc-item-db',
    ]);
    expect(store.providers()[3]?.enabled).toBe(false);
  });

  it('recovers gracefully from corrupt, partial or duplicate stored preferences', () => {
    const corrupt = setup('web', { [LOOKUP_PROVIDERS_KEY]: '{bad json' });
    expect(corrupt.store.providers()).toHaveLength(5);

    TestBed.resetTestingModule();
    const nonArray = setup('web', { [LOOKUP_PROVIDERS_KEY]: '"nope"' });
    expect(nonArray.store.providers()).toHaveLength(5);

    TestBed.resetTestingModule();
    const partial = setup('web', {
      [LOOKUP_MODE_KEY]: 'grocy',
      [LOOKUP_PROVIDERS_KEY]: JSON.stringify([
        null,
        { id: 'bogus', enabled: true },
        { id: 'open-beauty-facts', enabled: false },
        { id: 'open-beauty-facts', enabled: true },
        { id: 'open-products-facts' },
      ]),
    });
    expect(partial.store.lookupMode()).toBe('grocy');
    expect(partial.store.providers().map((p) => [p.id, p.enabled])).toEqual([
      ['open-beauty-facts', false],
      ['open-products-facts', true],
      ['open-food-facts', true],
      ['open-pet-food-facts', false],
      ['upc-item-db', true],
    ]);
  });
});
