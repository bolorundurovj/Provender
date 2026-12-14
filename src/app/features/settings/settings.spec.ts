import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import info from '../../../../test/fixtures/grocy/4.7.1/system-info.json';
import user from '../../../../test/fixtures/grocy/4.7.1/user.json';
import days from '../../../../test/fixtures/grocy/4.7.1/user-setting-due-soon-days.json';
import saved from '../../../../test/fixtures/grocy/4.7.1/user-settings-put.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { HttpPolicy } from '../../platform/http/http-policy';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { StockStore } from '../../core/stock/stock.store';
import { CredentialStore } from '../../core/credentials/credential-store';
import { UI_PLATFORM } from '../../platform/platform';
import { SettingsStore } from './settings.store';
import { SettingsPage } from './settings.page';

function setup() {
  const http = new FakeHttpPort();
  const prefs = new Map<string, string>();
  const refresh = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      SettingsStore,
      provideRouter([]),
      { provide: UI_PLATFORM, useValue: 'android' },
      {
        provide: PREFERENCE_STORE,
        useValue: {
          get: (key: string) => prefs.get(key) ?? null,
          set: (key: string, value: string) => prefs.set(key, value),
          remove: (key: string) => prefs.delete(key),
        },
      },
      {
        provide: CredentialStore,
        useValue: { connection: () => ({ grocy: { baseUrl: 'https://grocy.home.lan' } }) },
      },
      { provide: StockStore, useValue: { refresh } },
      { provide: HTTP_PORT, useValue: http },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  return { http, refresh, store: TestBed.inject(SettingsStore) };
}
describe('Settings', () => {
  it('loads the account and server, then refreshes stock only on successful changes', async () => {
    const { http, store, refresh } = setup();
    http.respond(
      ...[info, user, days].map(recordedOutcome),
      { kind: 'network' },
      recordedOutcome(saved),
    );
    await store.load();
    expect(store.days()).toBe(5);
    expect(store.user()?.username).toBeTruthy();
    await store.change(-1);
    expect(store.days()).toBe(5);
    expect(store.error()).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
    await Promise.all([store.change(1), store.change(1)]);
    expect(store.days()).toBe(6);
    expect(store.error()).toBe('');
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('does not save when reading the setting failed', async () => {
    const { http, store } = setup();
    http.respond(recordedOutcome(info), recordedOutcome(user), { kind: 'network' });
    await store.load();
    await store.change(-1);
    expect(store.error()).toBeTruthy();
    expect(http.requests).toHaveLength(3);
  });
  it('renders the server and shared setting on Android', async () => {
    const { http, refresh } = setup();
    http.respond(...[info, user, days, info, user, days, info, user, days].map(recordedOutcome));
    const fixture = TestBed.createComponent(SettingsPage);
    const el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.textContent).toContain('Connected');
    });
    expect(el.textContent).toContain('Manage account');
    expect(el.textContent).toContain('https://grocy.home.lan');
    expect(el.querySelector('output')?.textContent).toContain('5');
    const radios = el.querySelectorAll<HTMLInputElement>('input[name=httpPolicy]');
    expect(radios).toHaveLength(3);
    const policy = TestBed.inject(HttpPolicy);
    expect(policy.mode()).toBe('https-only');
    radios[1]?.click();
    expect(policy.mode()).toBe('local-only');
    expect(refresh).toHaveBeenCalledTimes(1);
    radios[2]?.click();
    expect(policy.mode()).toBe('allow-all');
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
