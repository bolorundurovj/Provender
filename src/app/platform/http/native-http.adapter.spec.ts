import { TestBed } from '@angular/core/testing';
import { type HttpOptions, type HttpResponse } from '@capacitor/core';
import { PREFERENCE_STORE } from '../storage/preference-store';
import { HttpPolicy } from './http-policy';
import { type HttpRequest } from './http-port';
import {
  NATIVE_HTTP_PLUGIN,
  LOCAL_NETWORK_ACCESS,
  NativeHttpAdapter,
  type NativeHttpPlugin,
} from './native-http.adapter';

const base: HttpRequest = {
  method: 'GET',
  url: 'https://grocy.test/api/system/info',
  headers: { 'GROCY-API-KEY': 'key' },
  timeoutMs: 1000,
};

function nativeResponse(data: unknown, status = 200, headers = {}): HttpResponse {
  return { data, status, headers, url: base.url };
}

describe('NativeHttpAdapter', () => {
  let plugin: { request: ReturnType<typeof vi.fn<NativeHttpPlugin['request']>> };
  let adapter: NativeHttpAdapter;
  let policy: HttpPolicy;
  let access: ReturnType<typeof vi.fn<() => Promise<void>>>;

  beforeEach(() => {
    const prefs = new Map<string, string>();
    access = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    plugin = { request: vi.fn<NativeHttpPlugin['request']>() };
    TestBed.configureTestingModule({
      providers: [
        { provide: LOCAL_NETWORK_ACCESS, useValue: access },
        { provide: NATIVE_HTTP_PLUGIN, useValue: plugin },
        {
          provide: PREFERENCE_STORE,
          useValue: {
            get: (key: string) => prefs.get(key) ?? null,
            set: (key: string, value: string) => prefs.set(key, value),
            remove: (key: string) => prefs.delete(key),
          },
        },
      ],
    });
    policy = TestBed.inject(HttpPolicy);
    adapter = TestBed.inject(NativeHttpAdapter);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function sentOptions(): HttpOptions {
    const options = plugin.request.mock.calls[0]?.[0];
    if (!options) {
      throw new Error('No native request was made');
    }
    return options;
  }

  it('sends a text request with timeouts and returns the response', async () => {
    plugin.request.mockResolvedValue(
      nativeResponse('{"a":1}', 200, { 'Content-Type': 'application/json' }),
    );
    expect(await adapter.send(base)).toEqual({
      kind: 'response',
      response: { status: 200, contentType: 'application/json', body: '{"a":1}' },
    });
    expect(access).not.toHaveBeenCalled();
    expect(sentOptions()).toEqual({
      url: base.url,
      method: 'GET',
      headers: { 'GROCY-API-KEY': 'key' },
      responseType: 'text',
      connectTimeout: 1000,
      readTimeout: 1000,
    });
  });

  it('blocks plain HTTP requests until HttpPolicy allows them', async () => {
    await expect(
      adapter.send({ ...base, url: 'http://192.168.1.4:9283/api/system/info' }),
    ).resolves.toEqual({ kind: 'network' });
    expect(access).not.toHaveBeenCalled();
    expect(plugin.request).not.toHaveBeenCalled();

    policy.setMode('local-only');
    await expect(
      adapter.send({ ...base, url: 'http://203.0.113.10:9283/api/system/info' }),
    ).resolves.toEqual({ kind: 'network' });
    expect(plugin.request).not.toHaveBeenCalled();

    policy.setMode('allow-all');
    plugin.request.mockResolvedValue(nativeResponse('ok'));
    await expect(
      adapter.send({ ...base, url: 'http://203.0.113.10:9283/api/system/info' }),
    ).resolves.toMatchObject({ kind: 'response' });
    expect(access).not.toHaveBeenCalled();
  });

  it.each(['192.168.1.4', '172.16.0.4', '10.1.2.3', 'grocy.local', '[fd00::1]'])(
    'checks permission before concurrent requests to %s',
    async (host) => {
      policy.setMode('local-only');
      plugin.request.mockResolvedValue(nativeResponse('ok'));
      const request = { ...base, url: 'http://' + host + ':9283/api/system/info' };
      const responses = [adapter.send(request), adapter.send(request)];
      expect(plugin.request).not.toHaveBeenCalled();
      await Promise.all(responses);
      expect(access).toHaveBeenCalledTimes(1);
      expect(plugin.request).toHaveBeenCalledTimes(2);
    },
  );

  it('does not send a request when local network permission is denied', async () => {
    policy.setMode('local-only');
    access.mockRejectedValue(new Error('Denied'));
    await expect(
      adapter.send({ ...base, url: 'http://grocy.lan/api/system/info' }),
    ).resolves.toEqual({ kind: 'network' });
    expect(plugin.request).not.toHaveBeenCalled();
  });

  it('uses native binary file decoding for product pictures', async () => {
    plugin.request.mockResolvedValue(nativeResponse('', 204));
    await adapter.send({
      ...base,
      method: 'PUT',
      body: { type: 'file', mime: 'image/jpeg', value: '/9j/' },
    });
    expect(sentOptions()).toMatchObject({
      dataType: 'file',
      data: '/9j/',
      headers: { 'Content-Type': 'image/jpeg' },
    });
  });
  it('sends JSON and form bodies with their content types', async () => {
    plugin.request.mockResolvedValue(nativeResponse(''));
    await adapter.send({ ...base, method: 'POST', body: { type: 'json', value: { amount: 1 } } });
    await adapter.send({ ...base, method: 'POST', body: { type: 'form', value: { state: '2' } } });
    const [json, form] = plugin.request.mock.calls.map(([options]) => options);
    expect(json).toMatchObject({
      data: { amount: 1 },
      headers: { 'Content-Type': 'application/json' },
    });
    expect(form).toMatchObject({
      data: { state: '2' },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
  });

  it.each([
    [null, ''],
    [undefined, ''],
    [{ a: 1 }, '{"a":1}'],
  ])('normalises native data %j to a text body', async (data, body) => {
    plugin.request.mockResolvedValue(nativeResponse(data, 204));
    expect(await adapter.send(base)).toEqual({
      kind: 'response',
      response: { status: 204, contentType: null, body },
    });
  });

  it.each([
    [new Error('SocketTimeoutException: timeout'), 'timeout'],
    [new Error('The request timed out.'), 'timeout'],
    [new Error('Unable to resolve host'), 'network'],
    ['offline', 'network'],
  ])('maps a native failure %s', async (error, kind) => {
    plugin.request.mockRejectedValue(error);
    expect(await adapter.send(base)).toEqual({ kind });
  });

  it('resolves timeout when the native call does not settle in time', async () => {
    vi.useFakeTimers();
    plugin.request.mockReturnValue(new Promise(() => undefined));
    const pending = adapter.send(base);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toEqual({ kind: 'timeout' });
  });

  it('resolves cancelled when the signal aborts', async () => {
    plugin.request.mockReturnValue(new Promise(() => undefined));
    const abort = new AbortController();
    const pending = adapter.send({ ...base, signal: abort.signal });
    abort.abort();
    expect(await pending).toEqual({ kind: 'cancelled' });
  });

  it('does not call the plugin when the signal is already aborted', async () => {
    const abort = new AbortController();
    abort.abort();
    expect(await adapter.send({ ...base, signal: abort.signal })).toEqual({ kind: 'cancelled' });
    expect(plugin.request).not.toHaveBeenCalled();
  });
});

describe('NATIVE_HTTP_PLUGIN', () => {
  it('exposes only the request method of the Capacitor plugin', () => {
    const plugin = TestBed.inject(NATIVE_HTTP_PLUGIN);
    expect(Object.keys(plugin)).toEqual(['request']);
    expect('ngOnDestroy' in plugin).toBe(false);
  });
});
