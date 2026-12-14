import { TestBed } from '@angular/core/testing';
import { PREFERENCE_STORE, type PreferenceStore } from '../storage/preference-store';
import {
  HTTP_POLICY_KEY,
  HttpPolicy,
  isLocalHost,
  isLoopbackHost,
  isPrivateOrLocalUrl,
} from './http-policy';

function createStore(initial: Record<string, string> = {}): PreferenceStore & {
  values: Map<string, string>;
} {
  const values = new Map(Object.entries(initial));
  return {
    values,
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      values.set(key, value);
    },
    remove: (key) => {
      values.delete(key);
    },
  };
}

describe('HttpPolicy', () => {
  function setup(initial: Record<string, string> = {}): {
    policy: HttpPolicy;
    store: ReturnType<typeof createStore>;
  } {
    const store = createStore(initial);
    TestBed.configureTestingModule({
      providers: [{ provide: PREFERENCE_STORE, useValue: store }],
    });
    return { policy: TestBed.inject(HttpPolicy), store };
  }

  it('defaults to https-only and blocks plain HTTP until enabled', () => {
    const { policy, store } = setup();
    expect(policy.mode()).toBe('https-only');
    expect(policy.httpAllowed()).toBe(false);
    expect(policy.isAllowed('https://grocy.example.com/api/system/info')).toBe(true);
    expect(policy.isAllowed('/api/system/info')).toBe(true);
    expect(policy.blockReason('http://192.168.1.20:9283/api/system/info')).toBe('https-only');
    expect(policy.blockReason('http://grocy.example.com')).toBe('https-only');
    expect(policy.blockReason('ftp://grocy.example.com')).toBe('https-only');
    expect(policy.blockReason('http://[invalid')).toBe('https-only');

    policy.setAllowHttp(true);
    expect(policy.mode()).toBe('allow-all');
    expect(policy.httpAllowed()).toBe(true);
    expect(store.values.get(HTTP_POLICY_KEY)).toBe('allow-all');
    expect(policy.isAllowed('http://203.0.113.10:9283/api/system/info')).toBe(true);
    expect(policy.isAllowed('http://grocy.example.com/api/system/info')).toBe(true);

    policy.setAllowHttp(false);
    expect(policy.mode()).toBe('https-only');
    expect(store.values.get(HTTP_POLICY_KEY)).toBe('https-only');
  });

  it('restricts plain HTTP to local and loopback hosts in local-only mode', () => {
    const { policy } = setup({ [HTTP_POLICY_KEY]: 'local-only' });
    expect(policy.mode()).toBe('local-only');
    expect(policy.httpAllowed()).toBe(true);
    for (const url of [
      'http://192.168.0.204:9283',
      'http://10.0.0.5:9283',
      'http://172.16.4.2:9283',
      'http://169.254.1.2',
      'http://127.0.0.1:4211',
      'http://localhost:4300',
      'http://[::1]:9283',
      'http://[fd00::1]:9283',
      'http://[fe80::1]:9283',
      'http://grocy.local:9283',
      'http://grocy.lan',
      'http://pantry:9283',
      'https://grocy.example.com',
    ]) {
      expect(policy.blockReason(url)).toBeNull();
    }
    for (const url of [
      'http://grocy.example.com',
      'http://203.0.113.10:9283',
      'http://172.32.0.1',
    ]) {
      expect(policy.blockReason(url)).toBe('local-only');
      expect(policy.isAllowed(url)).toBe(false);
    }
  });

  it('falls back to https-only when stored value is unknown', () => {
    const { policy } = setup({ [HTTP_POLICY_KEY]: 'invalid' });
    expect(policy.mode()).toBe('https-only');
  });

  it('classifies local, loopback and invalid hosts accurately', () => {
    expect(isLocalHost('http://192.168.1.20:9283')).toBe(true);
    expect(isLocalHost('http://localhost:4300')).toBe(false);
    expect(isLocalHost('not a url')).toBe(false);
    expect(isLoopbackHost('http://localhost:4300')).toBe(true);
    expect(isLoopbackHost('http://127.0.0.1:4211')).toBe(true);
    expect(isLoopbackHost('http://[::1]:4211')).toBe(true);
    expect(isLoopbackHost('not a url')).toBe(false);
    expect(isPrivateOrLocalUrl('http://localhost:4300')).toBe(true);
    expect(isPrivateOrLocalUrl('http://example.com')).toBe(false);
  });
});
