import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import config from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import unauthorized from '../../../../test/fixtures/grocy/4.7.1/error-unauthorized.json';
import systemInfo from '../../../../test/fixtures/grocy/4.7.1/system-info.json';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { requireConnection } from '../../core/connection/require-connection.guard';
import { CredentialStore } from '../../core/credentials/credential-store';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { HttpPolicy } from '../../platform/http/http-policy';
import { DEPLOYMENT, deployment } from '../../platform/deployment';
import { SECRET_STORE } from '../../platform/secure-storage/secret-store';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { SnackbarService } from '../../ui/overlay/snackbar.service';
import { ConnectPage } from './connect.page';
import { HTTP_DISABLED_MESSAGE, HTTP_LOCAL_ONLY_MESSAGE } from './connect.store';

describe('ConnectPage', () => {
  let http: FakeHttpPort;
  let stored: Map<string, string>;
  let prefs: Map<string, string>;
  let failSave: boolean;

  beforeEach(() => {
    http = new FakeHttpPort();
    stored = new Map();
    prefs = new Map();
    failSave = false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', canActivate: [requireConnection], children: [] },
          { path: 'connect', component: ConnectPage },
        ]),
        { provide: HTTP_PORT, useValue: http },
        { provide: CONNECTION_SOURCE, useExisting: CredentialStore },
        {
          provide: PREFERENCE_STORE,
          useValue: {
            get: (key: string) => prefs.get(key) ?? null,
            set: (key: string, value: string) => prefs.set(key, value),
            remove: (key: string) => prefs.delete(key),
          },
        },
        {
          provide: SECRET_STORE,
          useValue: {
            get: (key: string) => Promise.resolve(stored.get(key) ?? null),
            set: (key: string, value: string) => {
              if (failSave) return Promise.reject(new Error('storage full'));
              stored.set(key, value);
              return Promise.resolve();
            },
            remove: (key: string) => {
              stored.delete(key);
              return Promise.resolve();
            },
          },
        },
      ],
    });
  });

  function configure() {
    const meta = document.createElement('meta');
    meta.name = 'provender-deployment';
    Object.assign(meta.dataset, {
      url: 'http://grocy:9283/base',
      scope: 'server-a',
    });
    document.head.append(meta);
    const settings = deployment(document);
    meta.remove();
    TestBed.overrideProvider(DEPLOYMENT, {
      useValue: { ...settings, origin: 'https://app.example' },
    });
  }

  it('asks only for a personal key and saves the proxy origin for this upstream', async () => {
    configure();
    http.respond(recordedOutcome(systemInfo), recordedOutcome(config));
    const { element, settle } = await render();
    const address = element.querySelector<HTMLInputElement>('#server-address');
    expect(address?.readOnly).toBe(true);
    expect(address?.value).toBe('http://grocy:9283/base');
    type(element, '#server-address', 'https://other.example');
    expect(element.querySelector('#allow-http')).toBeNull();
    type(element, '#api-key', 'sample');
    button(element, 'Test connection').click();
    await settle();
    button(element, 'Save and continue').click();
    await settle();
    expect(TestBed.inject(CredentialStore).connection()?.grocy.baseUrl).toBe('https://app.example');
    expect(stored.has('provender.connection.server-a')).toBe(true);
  });

  it('requires an accepted personal key even on managed servers', async () => {
    configure();
    http.respond({ kind: 'network' }, recordedOutcome(unauthorized));
    const { element, settle } = await render();
    const test = button(element, 'Test connection');
    test.click();
    await settle();
    expect(http.requests).toHaveLength(0);
    type(element, '#api-key', 'sample');
    test.click();
    await settle();
    expect(element.textContent).toContain('Cannot connect to Grocy');
    test.click();
    await settle();
    expect(element.textContent).toContain('API key rejected');
    expect(button(element, 'Save and continue').disabled).toBe(true);
    expect(stored.size).toBe(0);
  });

  async function render(): Promise<{ element: HTMLElement; settle: () => Promise<void> }> {
    const fixture = TestBed.createComponent(ConnectPage);
    await fixture.whenStable();
    return {
      element: fixture.nativeElement as HTMLElement,
      settle: async () => {
        await fixture.whenStable();
      },
    };
  }

  function type(element: HTMLElement, selector: string, value: string): void {
    const input = element.querySelector<HTMLInputElement>(selector);
    if (!input) throw new Error(`Missing ${selector}`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
  }

  function toggleHttp(element: HTMLElement): void {
    const checkbox = element.querySelector<HTMLInputElement>('#allow-http');
    if (!checkbox) throw new Error('Missing #allow-http');
    checkbox.checked = !checkbox.checked;
    checkbox.dispatchEvent(new Event('change'));
  }

  function button(element: HTMLElement, name: string): HTMLButtonElement {
    const found = [...element.querySelectorAll('button')].find(
      (candidate) => candidate.textContent.trim() === name,
    );
    if (!found) throw new Error(`Missing ${name}`);
    return found;
  }

  it('shows the States board message for an address that is not a web address', async () => {
    const { element, settle } = await render();
    type(element, '#server-address', 'grocy.lan');
    await settle();
    const input = element.querySelector('#server-address');
    expect(element.querySelector('#server-address-error')?.textContent).toBe(
      "That isn't a web address. Try something like http://192.168.1.20:9283",
    );
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    button(element, 'Test connection').click();
    await settle();
    expect(http.requests).toHaveLength(0);
  });

  it('blocks plain HTTP until the Allow HTTP connections toggle is enabled', async () => {
    const { element, settle } = await render();
    type(element, '#server-address', 'http://192.168.1.20:9283');
    type(element, '#api-key', 'key-0123456789');
    await settle();
    expect(element.querySelector('#server-address-error')?.textContent).toBe(HTTP_DISABLED_MESSAGE);
    button(element, 'Test connection').click();
    await settle();
    expect(http.requests).toHaveLength(0);

    toggleHttp(element);
    await settle();
    expect(element.querySelector('#server-address-error')).toBeNull();

    TestBed.inject(HttpPolicy).setMode('local-only');
    type(element, '#server-address', 'http://203.0.113.10:9283');
    await settle();
    expect(element.querySelector('#server-address-error')?.textContent).toBe(
      HTTP_LOCAL_ONLY_MESSAGE,
    );
    expect(element.textContent).toContain('restricted to local networks');
  });

  it('keeps Save disabled until the key is accepted, then saves through the credential store', async () => {
    const { element, settle } = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    const snack = vi
      .spyOn(TestBed.inject(SnackbarService), 'show')
      .mockImplementation(() => undefined);
    expect(button(element, 'Save and continue').disabled).toBe(true);
    toggleHttp(element);
    type(element, '#server-address', 'http://grocy.lan:9283/');
    type(element, '#api-key', 'wrong-key');
    http.respond(recordedOutcome(unauthorized));
    button(element, 'Test connection').click();
    await settle();
    expect(element.querySelector('[role="status"]')?.textContent).toContain(
      'API key rejected (401)',
    );
    expect(button(element, 'Save and continue').disabled).toBe(true);
    type(element, '#api-key', 'right-key-0123456789');
    await settle();
    expect(element.querySelector('[role="status"]')).toBeNull();
    http.respond(recordedOutcome(systemInfo), recordedOutcome(config));
    button(element, 'Test connection').click();
    await settle();
    expect(element.querySelector('[role="status"]')?.textContent).toContain('Grocy 4.7.1 found');
    expect(button(element, 'Save and continue').disabled).toBe(false);
    button(element, 'Save and continue').click();
    await settle();
    await settle();
    expect(JSON.parse(stored.get('provender.connection') ?? '{}')).toEqual({
      grocy: { baseUrl: 'http://grocy.lan:9283', apiKey: 'right-key-0123456789' },
      barcodeBuddy: null,
    });
    expect(snack).toHaveBeenCalledWith({ message: 'Connected to grocy.lan:9283' });
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('shows an error and stays on the page when saving fails', async () => {
    const { element, settle } = await render();
    toggleHttp(element);
    type(element, '#server-address', 'http://grocy.lan');
    type(element, '#api-key', 'key-0123456789');
    http.respond(recordedOutcome(systemInfo), recordedOutcome(config));
    button(element, 'Test connection').click();
    await settle();
    failSave = true;
    button(element, 'Save and continue').click();
    await settle();
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('could not be saved');
    expect(stored.size).toBe(0);
  });

  it('shows the unreachable message with what to check', async () => {
    const { element, settle } = await render();
    type(element, '#server-address', 'https://grocy.home.lan');
    type(element, '#api-key', 'key-0123456789');
    http.respond({ kind: 'network' });
    button(element, 'Test connection').click();
    await settle();
    expect(element.querySelector('[role="status"]')?.textContent).toContain(
      "Can't reach grocy.home.lan",
    );
  });

  it('labels its fields and passes axe with a result shown', async () => {
    const { element, settle } = await render();
    toggleHttp(element);
    type(element, '#server-address', 'http://grocy.lan');
    type(element, '#api-key', 'key-0123456789');
    http.respond(recordedOutcome(systemInfo), recordedOutcome(config));
    button(element, 'Test connection').click();
    await settle();
    expect(element.querySelector('label[for="server-address"]')?.textContent).toBe('Server URL');
    expect(element.querySelector('label[for="api-key"]')?.textContent).toBe('API key');
    await expectNoSeriousA11yViolations(element);
  });

  it('sends users without a connection to the connect page', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    expect(router.url).toBe('/connect');
    stored.set(
      'provender.connection',
      JSON.stringify({ grocy: { baseUrl: 'http://g', apiKey: 'key' }, barcodeBuddy: null }),
    );
    TestBed.inject(CredentialStore);
    const fresh = TestBed.inject(Router);
    await fresh.navigateByUrl('/connect');
    expect(fresh.url).toBe('/connect');
  });
});
