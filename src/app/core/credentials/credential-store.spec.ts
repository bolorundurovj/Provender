import { TestBed } from '@angular/core/testing';
import { SECRET_STORE, type SecretStore } from '../../platform/secure-storage/secret-store';
import { type ConnectionConfig } from '../connection/connection-config';
import { CONNECTION_KEY, CredentialStore } from './credential-store';

const CONFIG: ConnectionConfig = {
  grocy: { baseUrl: 'https://grocy.home', apiKey: 'grocy-key-0123456789' },
  barcodeBuddy: { baseUrl: 'https://grocy.home/barcodebuddy', apiKey: 'bb-key-0123456789' },
};

function memoryStore(initial: Record<string, string> = {}): SecretStore & {
  values: Map<string, string>;
  reads: number;
} {
  const values = new Map(Object.entries(initial));
  const store = {
    values,
    reads: 0,
    get: (key: string) => {
      store.reads += 1;
      return Promise.resolve(values.get(key) ?? null);
    },
    set: (key: string, value: string) => {
      values.set(key, value);
      return Promise.resolve();
    },
    remove: (key: string) => {
      values.delete(key);
      return Promise.resolve();
    },
  };
  return store;
}

describe('CredentialStore', () => {
  function setUp(initial: Record<string, string> = {}): {
    credentials: CredentialStore;
    store: ReturnType<typeof memoryStore>;
  } {
    const store = memoryStore(initial);
    TestBed.configureTestingModule({ providers: [{ provide: SECRET_STORE, useValue: store }] });
    return { credentials: TestBed.inject(CredentialStore), store };
  }

  it('starts disconnected and saves the connection only through the secret store', async () => {
    const { credentials, store } = setUp();
    expect(await credentials.current()).toBeNull();
    expect(credentials.connected()).toBe(false);
    await credentials.save(CONFIG);
    expect(JSON.parse(store.values.get(CONNECTION_KEY) ?? '')).toEqual(CONFIG);
    expect(await credentials.current()).toEqual(CONFIG);
    expect(credentials.connected()).toBe(true);
  });

  it('loads a saved connection once and serves it from memory', async () => {
    const { credentials, store } = setUp({ [CONNECTION_KEY]: JSON.stringify(CONFIG) });
    expect(await credentials.current()).toEqual(CONFIG);
    expect(await credentials.current()).toEqual(CONFIG);
    expect(store.reads).toBe(1);
  });

  it('accepts a connection without Barcode Buddy', async () => {
    const { credentials } = setUp();
    await credentials.save({ grocy: CONFIG.grocy, barcodeBuddy: null });
    expect(credentials.knownSecrets()).toEqual(['grocy-key-0123456789']);
  });

  it('rejects an empty API key', async () => {
    const { credentials, store } = setUp();
    await expect(
      credentials.save({ grocy: { baseUrl: 'https://g', apiKey: '' }, barcodeBuddy: null }),
    ).rejects.toThrow();
    expect(store.values.size).toBe(0);
  });

  it.each([
    ['malformed JSON', '{not json'],
    ['an unexpected shape', JSON.stringify({ grocy: { baseUrl: 'x' } })],
  ])('discards %s', async (_name, stored) => {
    const { credentials, store } = setUp({ [CONNECTION_KEY]: stored });
    expect(await credentials.current()).toBeNull();
    expect(store.values.has(CONNECTION_KEY)).toBe(false);
  });

  it('treats unreadable secure storage as not connected', async () => {
    const { credentials, store } = setUp();
    store.get = () => Promise.reject(new Error('Secure storage is not available in this browser'));
    expect(await credentials.current()).toBeNull();
    expect(credentials.connected()).toBe(false);
  });

  it('signs out by removing everything it stored for this device', async () => {
    const { credentials, store } = setUp({ [CONNECTION_KEY]: JSON.stringify(CONFIG) });
    await credentials.current();
    await credentials.signOut();
    expect(store.values.size).toBe(0);
    expect(await credentials.current()).toBeNull();
    expect(credentials.connected()).toBe(false);
    expect(credentials.knownSecrets()).toEqual([]);
  });

  it('lists the stored keys as secrets for redaction', async () => {
    const { credentials } = setUp({ [CONNECTION_KEY]: JSON.stringify(CONFIG) });
    expect(credentials.knownSecrets()).toEqual([]);
    await credentials.current();
    expect(credentials.knownSecrets()).toEqual(['grocy-key-0123456789', 'bb-key-0123456789']);
  });
});
