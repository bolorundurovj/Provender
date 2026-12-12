import { InjectionToken, inject } from '@angular/core';
import { registerPlugin } from '@capacitor/core';
import { IS_NATIVE_PLATFORM } from '../platform';

export interface SecretStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface NativeSecureStorage {
  get(options: { key: string }): Promise<{ value: string }>;
  set(options: { key: string; value: string }): Promise<{ value: boolean }>;
  remove(options: { key: string }): Promise<{ value: boolean }>;
}

// Registered by capacitor-secure-storage-plugin (AndroidKeyStore); see docs/architecture/credential-storage.md.
export const NATIVE_PLUGIN_NAME = 'SecureStoragePlugin';
const MISSING_ITEM = 'Item with given key does not exist';
const DATABASE = 'provender';
const STORE = 'secrets';

function isMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes(MISSING_ITEM);
}

export function nativeSecretStore(plugin: NativeSecureStorage): SecretStore {
  return {
    async get(key) {
      try {
        return (await plugin.get({ key })).value;
      } catch (error: unknown) {
        if (isMissing(error)) {
          return null;
        }
        throw error;
      }
    },
    async set(key, value) {
      await plugin.set({ key, value });
    },
    async remove(key) {
      try {
        await plugin.remove({ key });
      } catch (error: unknown) {
        if (!isMissing(error)) {
          throw error;
        }
      }
    },
  };
}

function request<T>(operation: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => {
      resolve(operation.result);
    };
    operation.onerror = () => {
      reject(operation.error ?? new Error('IndexedDB request failed'));
    };
  });
}

export function indexedDbSecretStore(factory: IDBFactory | null): SecretStore {
  let database: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    if (!factory) {
      return Promise.reject(new Error('Secure storage is not available in this browser'));
    }
    database ??= new Promise((resolve, reject) => {
      const opening = factory.open(DATABASE, 1);
      opening.onupgradeneeded = () => {
        opening.result.createObjectStore(STORE);
      };
      opening.onsuccess = () => {
        resolve(opening.result);
      };
      opening.onerror = () => {
        database = null;
        reject(opening.error ?? new Error('Could not open secure storage'));
      };
    });
    return database;
  };
  const store = async (mode: IDBTransactionMode): Promise<IDBObjectStore> =>
    (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    async get(key) {
      const value: unknown = await request((await store('readonly')).get(key));
      return typeof value === 'string' ? value : null;
    },
    async set(key, value) {
      await request((await store('readwrite')).put(value, key));
    },
    async remove(key) {
      await request((await store('readwrite')).delete(key));
    },
  };
}

export const INDEXED_DB = new InjectionToken<IDBFactory | null>('IndexedDb', {
  providedIn: 'root',
  factory: () => (typeof indexedDB === 'undefined' ? null : indexedDB),
});

export const NATIVE_SECURE_STORAGE = new InjectionToken<NativeSecureStorage>(
  'NativeSecureStorage',
  {
    providedIn: 'root',
    factory: () => {
      // Wrapped so Angular does not probe the plugin proxy for lifecycle hooks such as ngOnDestroy.
      const plugin = registerPlugin<NativeSecureStorage>(NATIVE_PLUGIN_NAME);
      return {
        get: (options) => plugin.get(options),
        set: (options) => plugin.set(options),
        remove: (options) => plugin.remove(options),
      };
    },
  },
);

export const SECRET_STORE = new InjectionToken<SecretStore>('SecretStore', {
  providedIn: 'root',
  factory: () =>
    inject(IS_NATIVE_PLATFORM)
      ? nativeSecretStore(inject(NATIVE_SECURE_STORAGE))
      : indexedDbSecretStore(inject(INDEXED_DB)),
});
