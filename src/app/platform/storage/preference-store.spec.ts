import { TestBed } from '@angular/core/testing';
import { PREFERENCE_STORE, localPreferenceStore } from './preference-store';

describe('PreferenceStore', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('reads, writes and removes values in local storage by default', () => {
    const store = TestBed.inject(PREFERENCE_STORE);
    expect(store.get('k')).toBeNull();
    store.set('k', 'v');
    expect(localStorage.getItem('k')).toBe('v');
    expect(store.get('k')).toBe('v');
    store.remove('k');
    expect(store.get('k')).toBeNull();
  });

  it('keeps working when storage is unavailable or throws', () => {
    const missing = localPreferenceStore(null);
    missing.set('k', 'v');
    missing.remove('k');
    expect(missing.get('k')).toBeNull();
    const failing = localPreferenceStore({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage);
    expect(() => {
      failing.set('k', 'v');
      failing.remove('k');
    }).not.toThrow();
    expect(failing.get('k')).toBeNull();
  });
});
