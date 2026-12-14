import permissions from '../../../test/fixtures/grocy/4.7.1/user-permissions-admin.json';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import user from '../../../test/fixtures/grocy/4.7.1/user.json';
import { FakeHttpPort, recordedOutcome } from '../../testing/fixtures';
import { CONNECTION_SOURCE } from '../core/connection/connection-config';
import { CONNECTION_KEY, CredentialStore } from '../core/credentials/credential-store';
import { HTTP_PORT } from '../platform/http/provide-http';
import { SECRET_STORE } from '../platform/secure-storage/secret-store';
import { ConfirmService } from '../ui/overlay/confirm.service';
import { ShellStore, initialsOf } from './shell.store';

const CONNECTION = {
  grocy: { baseUrl: 'https://grocy.home.lan:8443', apiKey: 'key-0123456789' },
  barcodeBuddy: null,
};

describe('ShellStore', () => {
  let http: FakeHttpPort;
  let stored: Map<string, string>;

  function setUp(connected: boolean): ShellStore {
    http = new FakeHttpPort();
    stored = new Map(connected ? [[CONNECTION_KEY, JSON.stringify(CONNECTION)]] : []);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HTTP_PORT, useValue: http },
        { provide: CONNECTION_SOURCE, useExisting: CredentialStore },
        {
          provide: SECRET_STORE,
          useValue: {
            get: (key: string) => Promise.resolve(stored.get(key) ?? null),
            set: () => Promise.resolve(),
            remove: (key: string) => {
              stored.delete(key);
              return Promise.resolve();
            },
          },
        },
      ],
    });
    return TestBed.inject(ShellStore);
  }

  async function settle(): Promise<void> {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
    }
  }

  it('loads the account and host once connected', async () => {
    const store = setUp(true);
    http.respond(recordedOutcome(user), recordedOutcome(permissions));
    await settle();
    expect(store.connected()).toBe(true);
    expect(store.host()).toBe('grocy.home.lan:8443');
    expect(store.account()?.username).toBe('admin');
    expect(store.initials()).toBe('AD');
  });

  it('shows nothing when not connected', async () => {
    const store = setUp(false);
    await settle();
    expect(store.host()).toBeNull();
    expect(store.account()).toBeNull();
    expect(store.initials()).toBe('');
    expect(http.requests).toHaveLength(0);
  });

  it('keeps the account empty when it cannot be loaded', async () => {
    const store = setUp(true);
    http.respond({ kind: 'network' });
    await settle();
    expect(store.account()).toBeNull();
  });

  it('signs out after confirmation and opens the connect page', async () => {
    const store = setUp(true);
    http.respond(recordedOutcome(user), recordedOutcome(permissions));
    await settle();
    const confirm = vi.spyOn(TestBed.inject(ConfirmService), 'confirm');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    confirm.mockResolvedValueOnce(false);
    await store.signOut();
    expect(stored.size).toBe(1);
    confirm.mockResolvedValueOnce(true);
    await store.signOut();
    expect(confirm).toHaveBeenLastCalledWith({
      title: 'Sign out of this device?',
      body: 'The Grocy server address and API key are removed from this device. Your data in Grocy is not affected.',
      confirmLabel: 'Sign out',
    });
    expect(stored.size).toBe(0);
    expect(navigate).toHaveBeenCalledWith('/connect');
    await settle();
    expect(store.account()).toBeNull();
  });

  it.each([
    ['Ada Lovelace', 'AL'],
    ['Mary Ann Evans', 'ME'],
    ['admin', 'AD'],
    ['  ', ''],
  ])('makes initials for %j', (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});
