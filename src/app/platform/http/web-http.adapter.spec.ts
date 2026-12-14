import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PREFERENCE_STORE } from '../storage/preference-store';
import { HttpPolicy } from './http-policy';
import { type HttpRequest } from './http-port';
import { WebHttpAdapter } from './web-http.adapter';

const base: HttpRequest = {
  method: 'GET',
  url: '/api/system/info',
  headers: { 'GROCY-API-KEY': 'key' },
  timeoutMs: 1000,
};

describe('WebHttpAdapter', () => {
  let adapter: WebHttpAdapter;
  let controller: HttpTestingController;
  let policy: HttpPolicy;

  beforeEach(() => {
    const prefs = new Map<string, string>();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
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
    adapter = TestBed.inject(WebHttpAdapter);
    controller = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    controller.verify();
    vi.useRealTimers();
  });

  it('reads saved product pictures without corrupting binary bytes', async () => {
    const result = adapter.send({ ...base, binary: true });
    const call = controller.expectOne(base.url);
    expect(call.request.responseType).toBe('arraybuffer');
    call.flush(new Uint8Array([255, 216, 255, 224]).buffer);
    expect(await result).toMatchObject({ kind: 'response', response: { body: '/9j/4A==' } });
  });
  it('sends raw file bytes to Grocy', async () => {
    const pending = adapter.send({
      ...base,
      method: 'PUT',
      body: { type: 'file', mime: 'image/jpeg', value: '/9j/' },
    });
    const request = controller.expectOne(base.url);
    expect(request.request.headers.get('Content-Type')).toBe('image/jpeg');
    expect(request.request.body).toEqual(new Uint8Array([255, 216, 255]).buffer);
    request.flush(null, { status: 204, statusText: 'No Content' });
    expect((await pending).kind).toBe('response');
  });
  it('returns status, content type and text body of a success', async () => {
    const pending = adapter.send(base);
    const request = controller.expectOne('/api/system/info');
    expect(request.request.headers.get('GROCY-API-KEY')).toBe('key');
    expect(request.request.responseType).toBe('text');
    request.flush('{"a":1}', { headers: new HttpHeaders({ 'content-type': 'application/json' }) });
    expect(await pending).toEqual({
      kind: 'response',
      response: { status: 200, contentType: 'application/json', body: '{"a":1}' },
    });
  });

  it('treats a null success body as empty', async () => {
    const pending = adapter.send(base);
    controller.expectOne('/api/system/info').flush(null, { status: 204, statusText: 'No Content' });
    expect(await pending).toEqual({
      kind: 'response',
      response: { status: 204, contentType: null, body: '' },
    });
  });

  it('sends a JSON body as an object', async () => {
    const pending = adapter.send({
      ...base,
      method: 'POST',
      body: { type: 'json', value: { amount: 1 } },
    });
    const request = controller.expectOne('/api/system/info');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ amount: 1 });
    request.flush('');
    await pending;
  });

  it('sends a form body URL encoded with the form content type', async () => {
    const pending = adapter.send({
      ...base,
      method: 'POST',
      body: { type: 'form', value: { barcode: 'A B', state: '2' } },
    });
    const request = controller.expectOne('/api/system/info');
    expect(request.request.body).toBe('barcode=A+B&state=2');
    expect(request.request.headers.get('Content-Type')).toBe('application/x-www-form-urlencoded');
    request.flush('');
    await pending;
  });

  it('returns an HTTP error status as a response with its text body', async () => {
    const pending = adapter.send(base);
    controller.expectOne('/api/system/info').flush('{"error_message":"x"}', {
      status: 400,
      statusText: 'Bad Request',
      headers: { 'content-type': 'application/json' },
    });
    expect(await pending).toEqual({
      kind: 'response',
      response: { status: 400, contentType: 'application/json', body: '{"error_message":"x"}' },
    });
  });

  it('returns an empty body for an HTTP error without text', async () => {
    const pending = adapter.send(base);
    controller.expectOne('/api/system/info').flush(null, { status: 401, statusText: 'No' });
    expect(await pending).toEqual({
      kind: 'response',
      response: { status: 401, contentType: null, body: '' },
    });
  });

  it('maps a connection failure to network', async () => {
    const pending = adapter.send(base);
    controller.expectOne('/api/system/info').error(new ProgressEvent('error'));
    expect(await pending).toEqual({ kind: 'network' });
  });

  it('maps an elapsed timeout to timeout and cancels the request', async () => {
    vi.useFakeTimers();
    const pending = adapter.send(base);
    const request = controller.expectOne('/api/system/info');
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toEqual({ kind: 'timeout' });
    expect(request.cancelled).toBe(true);
  });

  it('cancels an in-flight request when the signal aborts', async () => {
    const abort = new AbortController();
    const pending = adapter.send({ ...base, signal: abort.signal });
    const request = controller.expectOne('/api/system/info');
    abort.abort();
    expect(await pending).toEqual({ kind: 'cancelled' });
    expect(request.cancelled).toBe(true);
  });

  it('does not send when the signal is already aborted', async () => {
    const abort = new AbortController();
    abort.abort();
    expect(await adapter.send({ ...base, signal: abort.signal })).toEqual({ kind: 'cancelled' });
    controller.expectNone('/api/system/info');
  });

  it('blocks plain HTTP requests until HttpPolicy allows them', async () => {
    const url = 'http://192.168.1.20:9283/api/system/info';
    expect(await adapter.send({ ...base, url })).toEqual({ kind: 'network' });
    controller.expectNone(url);

    policy.setAllowHttp(true);
    const pending = adapter.send({ ...base, url });
    controller.expectOne(url).flush('{}');
    expect(await pending).toMatchObject({ kind: 'response', response: { status: 200 } });
  });
});
