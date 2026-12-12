import * as v from 'valibot';
import bbNoKey from '../../../../test/fixtures/barcode-buddy/1.8.1.8/system-info-no-key.json';
import bbSystemInfo from '../../../../test/fixtures/barcode-buddy/1.8.1.8/system-info.json';
import bbInvalidMode from '../../../../test/fixtures/barcode-buddy/1.8.1.8/state-setmode-invalid.json';
import bbUnknownRoute from '../../../../test/fixtures/barcode-buddy/1.8.1.8/unknown-route.json';
import consumeInsufficient from '../../../../test/fixtures/grocy/4.7.1/booking-consume-insufficient.json';
import unauthorized from '../../../../test/fixtures/grocy/4.7.1/error-unauthorized.json';
import objectNotFound from '../../../../test/fixtures/grocy/4.7.1/error-object-not-found.json';
import unknownRoute from '../../../../test/fixtures/grocy/4.7.1/error-unknown-route.json';
import updateMissing from '../../../../test/fixtures/grocy/4.7.1/object-update-missing.json';
import restrictedConsume from '../../../../test/fixtures/grocy/4.7.1/restricted-consume.json';
import byBarcodeUnknown from '../../../../test/fixtures/grocy/4.7.1/stock-by-barcode-unknown.json';
import productNotFound from '../../../../test/fixtures/grocy/4.7.1/stock-product-not-found.json';
import systemInfo from '../../../../test/fixtures/grocy/4.7.1/system-info.json';
import transactionUndo from '../../../../test/fixtures/grocy/4.7.1/transaction-undo.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import type { ConnectionConfig, ConnectionSource } from '../../core/connection/connection-config';
import { getSystemInfo } from '../grocy/system';
import {
  ApiClient,
  type ApiRequest,
  buildUrl,
  DEFAULT_TIMEOUT_MS,
  SLOW_REQUEST_MS,
} from './api-client';
import { type ApiError, type ApiResult, describeApiError } from './api-error';

const GROCY_KEY = 'grocy-secret-key-123';
const BB_KEY = 'bb-secret-key-456';
const CONFIG: ConnectionConfig = {
  grocy: { baseUrl: 'https://grocy.test/', apiKey: GROCY_KEY },
  barcodeBuddy: { baseUrl: 'https://grocy.test/barcodebuddy', apiKey: BB_KEY },
};

function source(config: ConnectionConfig | null = CONFIG): ConnectionSource {
  return { current: () => Promise.resolve(config) };
}

function expectError<T>(result: ApiResult<T>): ApiError {
  if (result.ok) {
    throw new Error('Expected an error result');
  }
  return result.error;
}

const anything: ApiRequest<unknown> = {
  service: 'grocy',
  method: 'POST',
  path: 'stock/products/5/consume',
  schema: v.unknown(),
};

describe('ApiClient', () => {
  let http: FakeHttpPort;
  let client: ApiClient;

  beforeEach(() => {
    http = new FakeHttpPort();
    client = new ApiClient(http, source());
  });

  it('validates a recorded response into the typed model', async () => {
    http.respond(recordedOutcome(systemInfo));
    const result = await client.request(getSystemInfo());
    expect(result).toEqual({ ok: true, value: { version: '4.7.1', releaseDate: '2026-09-04' } });
  });

  it('sends the Grocy key header to the configured base URL', async () => {
    http.respond(recordedOutcome(systemInfo));
    await client.request(getSystemInfo());
    expect(http.lastRequest).toEqual({
      method: 'GET',
      url: 'https://grocy.test/api/system/info',
      headers: { Accept: 'application/json', 'GROCY-API-KEY': GROCY_KEY },
      timeoutMs: DEFAULT_TIMEOUT_MS,
    });
  });

  it('passes body, signal and timeout through to the transport', async () => {
    const controller = new AbortController();
    http.respond(recordedOutcome(transactionUndo));
    await client.request({
      ...anything,
      body: { type: 'json', value: { amount: 1 } },
      signal: controller.signal,
      timeoutMs: 5000,
    });
    expect(http.lastRequest.body).toEqual({ type: 'json', value: { amount: 1 } });
    expect(http.lastRequest.signal).toBe(controller.signal);
    expect(http.lastRequest.timeoutMs).toBe(5000);
  });

  it('accepts an empty 204 response when the schema allows null', async () => {
    http.respond(recordedOutcome(transactionUndo));
    const result = await client.request({ ...anything, schema: v.null() });
    expect(result).toEqual({ ok: true, value: null });
  });

  it('returns NotConnected without sending when there is no connection', async () => {
    client = new ApiClient(http, source(null));
    const error = expectError(await client.request(getSystemInfo()));
    expect(error).toEqual({
      kind: 'NotConnected',
      service: 'grocy',
      method: 'GET',
      path: 'system/info',
    });
    expect(http.requests).toHaveLength(0);
  });

  it('returns NotConnected for Barcode Buddy when it is not configured', async () => {
    client = new ApiClient(http, source({ grocy: CONFIG.grocy, barcodeBuddy: null }));
    const error = expectError(
      await client.request({ ...anything, service: 'barcodeBuddy', path: 'system/info' }),
    );
    expect(error.kind).toBe('NotConnected');
  });

  it.each([
    ['401 with an empty HTML body', unauthorized, { kind: 'Unauthorized' }],
    [
      '403 permission missing',
      restrictedConsume,
      {
        kind: 'Forbidden',
        message: 'Permission missing: STOCK_CONSUME',
        permission: 'STOCK_CONSUME',
      },
    ],
    ['404 object not found', objectNotFound, { kind: 'NotFound', message: 'Object not found' }],
    [
      '400 unknown product',
      productNotFound,
      { kind: 'NotFound', message: 'Product does not exist or is inactive' },
    ],
    [
      '400 unknown barcode',
      byBarcodeUnknown,
      { kind: 'NotFound', message: 'No product with barcode 5201054017135 found' },
    ],
    [
      '400 update of a missing object',
      updateMissing,
      { kind: 'NotFound', message: 'Object not found' },
    ],
    [
      '400 insufficient stock',
      consumeInsufficient,
      {
        kind: 'Validation',
        message:
          'Amount to be consumed cannot be > current stock amount (if supplied, at the desired location)',
      },
    ],
    ['200 HTML for an unknown route', unknownRoute, { kind: 'InvalidResponse' }],
  ])('maps a recorded %s', async (_name, fixture, expected) => {
    http.respond(recordedOutcome(fixture));
    const error = expectError(await client.request(anything));
    expect(error).toMatchObject({ ...expected, service: 'grocy', method: 'POST' });
  });

  it('maps a 403 without a Grocy message to Forbidden with no permission', async () => {
    http.respond({ kind: 'response', response: { status: 403, contentType: null, body: '' } });
    expect(expectError(await client.request(anything))).toMatchObject({
      kind: 'Forbidden',
      message: 'Permission missing',
      permission: null,
    });
  });

  it('maps a 404 and other 4xx without a message', async () => {
    http.respond(
      { kind: 'response', response: { status: 404, contentType: null, body: '' } },
      { kind: 'response', response: { status: 409, contentType: null, body: '' } },
    );
    expect(expectError(await client.request(anything))).toMatchObject({
      kind: 'NotFound',
      message: 'Not found',
    });
    expect(expectError(await client.request(anything))).toMatchObject({
      kind: 'Validation',
      message: 'Request rejected with status 409',
    });
  });

  it('maps 5xx to ServerError and keeps a Grocy message when present', async () => {
    http.respond(
      {
        kind: 'response',
        response: { status: 502, contentType: 'text/html', body: 'Bad gateway' },
      },
      {
        kind: 'response',
        response: {
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error_message: 'Database is locked' }),
        },
      },
    );
    expect(expectError(await client.request(anything))).toMatchObject({
      kind: 'ServerError',
      status: 502,
      message: null,
    });
    expect(expectError(await client.request(anything))).toMatchObject({
      kind: 'ServerError',
      status: 500,
      message: 'Database is locked',
    });
  });

  it.each([
    ['network', 'Network'],
    ['timeout', 'Timeout'],
    ['cancelled', 'Cancelled'],
  ] as const)('maps a %s transport failure', async (kind, expected) => {
    http.respond({ kind });
    expect(expectError(await client.request(anything)).kind).toBe(expected);
  });

  it('reports a schema mismatch as InvalidResponse with the failing path', async () => {
    http.respond(recordedOutcome(systemInfo));
    const error = expectError(
      await client.request({ ...anything, schema: v.object({ grocy_version: v.string() }) }),
    );
    expect(error.kind).toBe('InvalidResponse');
    expect(describeApiError(error)).toContain('grocy_version');
  });

  it('reports malformed JSON as InvalidResponse', async () => {
    http.respond({
      kind: 'response',
      response: { status: 200, contentType: 'application/json', body: '{"truncated":' },
    });
    expect(expectError(await client.request(anything))).toMatchObject({
      kind: 'InvalidResponse',
      detail: 'Response body is not valid JSON',
    });
  });

  it('reports a response without content type as InvalidResponse', async () => {
    http.respond({ kind: 'response', response: { status: 200, contentType: null, body: 'x' } });
    expect(expectError(await client.request(anything))).toMatchObject({
      kind: 'InvalidResponse',
      detail: 'Expected JSON, got no content type',
    });
  });

  describe('Barcode Buddy', () => {
    const bbRequest: ApiRequest<{ version: string }> = {
      service: 'barcodeBuddy',
      method: 'GET',
      path: 'system/info',
      schema: v.object({ version: v.string() }),
    };

    it('sends the Barcode Buddy key and unwraps the data envelope', async () => {
      http.respond(recordedOutcome(bbSystemInfo));
      const result = await client.request(bbRequest);
      expect(result).toEqual({ ok: true, value: { version: '1.8.1.8' } });
      expect(http.lastRequest.url).toBe('https://grocy.test/barcodebuddy/api/system/info');
      expect(http.lastRequest.headers).toEqual({
        Accept: 'application/json',
        'BBUDDY-API-KEY': BB_KEY,
      });
    });

    it.each([
      ['401', bbNoKey, { kind: 'Unauthorized' }],
      ['400', bbInvalidMode, { kind: 'Validation', message: 'Invalid state provided' }],
      ['404', bbUnknownRoute, { kind: 'NotFound', message: 'API call not found' }],
    ])('maps a recorded %s envelope', async (_status, fixture, expected) => {
      http.respond(recordedOutcome(fixture));
      expect(expectError(await client.request(bbRequest))).toMatchObject(expected);
    });

    it('rejects a success body without the envelope', async () => {
      http.respond(recordedOutcome(systemInfo));
      expect(expectError(await client.request(bbRequest)).kind).toBe('InvalidResponse');
    });

    it('rejects an error body without the envelope', async () => {
      http.respond(recordedOutcome(productNotFound));
      expect(expectError(await client.request(bbRequest))).toMatchObject({
        kind: 'Validation',
        message: 'Request rejected with status 400',
      });
    });
  });

  describe('slow requests', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('signals after 8 seconds without cancelling and clears when done', async () => {
      const counts: number[] = [];
      const onSlow = vi.fn();
      let finish: (value: ReturnType<typeof recordedOutcome>) => void = () => undefined;
      http.respond(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      client = new ApiClient(http, source(), {
        onSlowCountChange: (count) => counts.push(count),
      });
      const pending = client.request({ ...getSystemInfo(), onSlow });
      await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS - 1);
      expect(onSlow).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(onSlow).toHaveBeenCalledOnce();
      expect(counts).toEqual([1]);
      finish(recordedOutcome(systemInfo));
      const result = await pending;
      expect(result.ok).toBe(true);
      expect(counts).toEqual([1, 0]);
    });

    it('does not signal a request that finishes before 8 seconds', async () => {
      const onSlow = vi.fn();
      const counts: number[] = [];
      client = new ApiClient(http, source(), { onSlowCountChange: (c) => counts.push(c) });
      http.respond(recordedOutcome(systemInfo));
      await client.request({ ...getSystemInfo(), onSlow });
      await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS * 2);
      expect(onSlow).not.toHaveBeenCalled();
      expect(counts).toEqual([]);
    });
  });

  it('never includes either API key in any error', async () => {
    const fixtures = [unauthorized, restrictedConsume, productNotFound, unknownRoute];
    for (const fixture of fixtures) {
      http.respond(recordedOutcome(fixture));
      const error = expectError(await client.request(anything));
      const text = `${JSON.stringify(error)} ${describeApiError(error)}`;
      expect(text).not.toContain(GROCY_KEY);
      expect(text).not.toContain(BB_KEY);
    }
    for (const kind of ['network', 'timeout', 'cancelled'] as const) {
      http.respond({ kind });
      const error = expectError(await client.request(anything));
      expect(JSON.stringify(error)).not.toContain(GROCY_KEY);
    }
  });

  it('describes each error kind without the request body', () => {
    const context = { service: 'grocy', method: 'GET', path: 'stock' } as const;
    expect(describeApiError({ kind: 'Network', ...context })).toBe('Network (GET stock)');
    expect(describeApiError({ kind: 'Validation', message: 'Bad', ...context })).toBe(
      'Validation (GET stock): Bad',
    );
    expect(describeApiError({ kind: 'ServerError', status: 500, message: null, ...context })).toBe(
      'ServerError 500 (GET stock)',
    );
  });

  it('builds URLs with encoded and repeated query parameters', () => {
    expect(
      buildUrl({ baseUrl: '', apiKey: GROCY_KEY }, '/objects/stock_log', {
        'query[]': ['product_id=3', 'undone=0'],
        limit: 5,
        order: 'row_created_timestamp:desc',
      }),
    ).toBe(
      '/api/objects/stock_log?query%5B%5D=product_id%3D3&query%5B%5D=undone%3D0&limit=5&order=row_created_timestamp%3Adesc',
    );
    expect(buildUrl({ baseUrl: 'http://h//', apiKey: GROCY_KEY }, 'stock')).toBe(
      'http://h/api/stock',
    );
  });
});
