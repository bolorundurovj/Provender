import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { RecipeMappingsStore, RECIPE_MAPPINGS_KEY } from './recipe-mappings.store';

describe('RecipeMappingsStore', () => {
  function storeWith(raw: string | null): RecipeMappingsStore {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PREFERENCE_STORE,
          useValue: { get: () => raw, set: vi.fn() },
        },
      ],
    });
    return TestBed.inject(RecipeMappingsStore);
  }

  it('ignores malformed stored values', () => {
    expect(storeWith('not json').mappings()).toEqual([]);
    expect(storeWith('{"a":1}').mappings()).toEqual([]);
    expect(storeWith('[1,2]').mappings()).toEqual([]);
  });

  it('keeps valid stored mappings', () => {
    expect(storeWith('[{"lineKey":"y","productId":1,"unitId":2}]').mappings()).toEqual([
      { lineKey: 'y', productId: 1, unitId: 2 },
    ]);
  });

  it('replaces an existing mapping for the same line', () => {
    const values = new Map<string, string>();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PREFERENCE_STORE,
          useValue: {
            get: (key: string) => values.get(key) ?? null,
            set: (key: string, value: string) => values.set(key, value),
          },
        },
      ],
    });
    const store = TestBed.inject(RecipeMappingsStore);
    store.remember({ lineKey: 'oil', productId: 1, unitId: 2 });
    store.remember({ lineKey: 'oil', productId: 3, unitId: 4 });
    expect(store.mappings()).toHaveLength(1);
    expect(store.mappings()[0]?.productId).toBe(3);
    expect(values.get(RECIPE_MAPPINGS_KEY)).toContain('oil');
    store.forget('missing');
    expect(store.mappings()).toHaveLength(1);
    store.forget('oil');
    expect(store.mappings()).toEqual([]);
  });
});
