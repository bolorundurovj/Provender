import { TestBed } from '@angular/core/testing';
import { type HttpOptions, type HttpResponse } from '@capacitor/core';
import { type HttpRequest } from './http-port';
import {
  NATIVE_HTTP_PLUGIN,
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

  beforeEach(() => {
    plugin = { request: vi.fn<NativeHttpPlugin['request']>() };
    TestBed.configureTestingModule({
      providers: [{ provide: NATIVE_HTTP_PLUGIN, useValue: plugin }],
    });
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
    expect(sentOptions()).toEqual({
      url: base.url,
      method: 'GET',
      headers: { 'GROCY-API-KEY': 'key' },
      responseType: 'text',
      connectTimeout: 1000,
      readTimeout: 1000,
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
