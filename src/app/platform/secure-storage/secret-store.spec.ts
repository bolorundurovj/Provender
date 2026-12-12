import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { IS_NATIVE_PLATFORM } from '../platform';
import {
  INDEXED_DB,
  NATIVE_SECURE_STORAGE,
  type NativeSecureStorage,
  SECRET_STORE,
  indexedDbSecretStore,
  nativeSecretStore,
} from './secret-store';

const MISSING = 'Item with given key does not exist';

function fakePlugin(): NativeSecureStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    get: ({ key }) => {
      const value = values.get(key);
      return value === undefined ? Promise.reject(new Error(MISSING)) : Promise.resolve({ value });
    },
    set: ({ key, value }) => {
      values.set(key, value);
      return Promise.resolve({ value: true });
    },
    remove: ({ key }) =>
      values.delete(key) ? Promise.resolve({ value: true }) : Promise.reject(new Error(MISSING)),
  };
}

describe('native secret store', () => {
  it('reads, writes and removes through the plugin', async () => {
    const plugin = fakePlugin();
    const store = nativeSecretStore(plugin);
    expect(await store.get('k')).toBeNull();
    await store.set('k', 'secret');
    expect(plugin.values.get('k')).toBe('secret');
    expect(await store.get('k')).toBe('secret');
    await store.remove('k');
    await store.remove('k');
    expect(await store.get('k')).toBeNull();
  });

  it('treats a missing item given as a plain string as null', async () => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the plugin rejects with a plain string
    const store = nativeSecretStore({ ...fakePlugin(), get: () => Promise.reject(MISSING) });
    expect(await store.get('k')).toBeNull();
  });

  it('passes on other plugin failures', async () => {
    const failure = new Error('KeyStore unavailable');
    const store = nativeSecretStore({
      ...fakePlugin(),
      get: () => Promise.reject(failure),
      remove: () => Promise.reject(failure),
    });
    await expect(store.get('k')).rejects.toBe(failure);
    await expect(store.remove('k')).rejects.toBe(failure);
  });
});

describe('IndexedDB secret store', () => {
  it('persists values per origin database and removes them', async () => {
    const factory = new IDBFactory();
    const store = indexedDbSecretStore(factory);
    expect(await store.get('k')).toBeNull();
    await store.set('k', 'secret');
    expect(await indexedDbSecretStore(factory).get('k')).toBe('secret');
    await store.set('k', 'other');
    expect(await store.get('k')).toBe('other');
    await store.remove('k');
    expect(await store.get('k')).toBeNull();
  });

  it('fails clearly when IndexedDB is unavailable', async () => {
    const store = indexedDbSecretStore(null);
    await expect(store.set('k', 'v')).rejects.toThrow(/not available/);
    await expect(store.get('k')).rejects.toThrow(/not available/);
  });

  it('reports a database that cannot be opened and retries later', async () => {
    const working = new IDBFactory();
    let fail = true;
    const factory = {
      open: (name: string, version?: number) => {
        if (fail) {
          fail = false;
          const failing = { error: new DOMException('Blocked') } as unknown as IDBOpenDBRequest;
          queueMicrotask(() => {
            (failing.onerror as (() => void) | null)?.();
          });
          return failing;
        }
        return working.open(name, version);
      },
    } as unknown as IDBFactory;
    const store = indexedDbSecretStore(factory);
    await expect(store.get('k')).rejects.toThrow('Blocked');
    expect(await store.get('k')).toBeNull();
  });
});

describe('SECRET_STORE', () => {
  it('uses IndexedDB in the browser', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: IS_NATIVE_PLATFORM, useValue: false },
        { provide: INDEXED_DB, useValue: new IDBFactory() },
      ],
    });
    const store = TestBed.inject(SECRET_STORE);
    await store.set('k', 'v');
    expect(await store.get('k')).toBe('v');
  });

  it('uses the Keystore plugin under Capacitor', async () => {
    const plugin = fakePlugin();
    TestBed.configureTestingModule({
      providers: [
        { provide: IS_NATIVE_PLATFORM, useValue: true },
        { provide: NATIVE_SECURE_STORAGE, useValue: plugin },
      ],
    });
    await TestBed.inject(SECRET_STORE).set('k', 'v');
    expect(plugin.values.get('k')).toBe('v');
  });

  it('defaults to the registered native plugin and the global IndexedDB', () => {
    expect(typeof TestBed.inject(NATIVE_SECURE_STORAGE).get).toBe('function');
    expect(TestBed.inject(INDEXED_DB)).toBeNull();
  });
});

describe('NATIVE_SECURE_STORAGE', () => {
  it('exposes only the storage methods of the Capacitor plugin', () => {
    const plugin = TestBed.inject(NATIVE_SECURE_STORAGE);
    expect(Object.keys(plugin)).toEqual(['get', 'set', 'remove']);
    expect('ngOnDestroy' in plugin).toBe(false);
  });
});
