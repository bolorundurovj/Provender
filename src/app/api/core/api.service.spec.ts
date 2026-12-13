import { TestBed } from '@angular/core/testing';
import systemInfo from '../../../../test/fixtures/grocy/4.7.1/system-info.json';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { getSystemInfo } from '../grocy/system';
import { SLOW_REQUEST_MS } from './api-client';
import { type HttpOutcome } from '../../platform/http/http-port';
import { Api } from './api.service';

describe('Api', () => {
  let http: FakeHttpPort;

  beforeEach(() => {
    http = new FakeHttpPort();
    TestBed.configureTestingModule({
      providers: [
        { provide: HTTP_PORT, useValue: http },
        {
          provide: CONNECTION_SOURCE,
          useValue: {
            current: () =>
              Promise.resolve({
                grocy: { baseUrl: '', apiKey: 'key' },
                barcodeBuddy: null,
              }),
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends requests through the injected transport and connection', async () => {
    http.respond(recordedOutcome(systemInfo));
    const result = await TestBed.inject(Api).request(getSystemInfo());
    expect(result.ok).toBe(true);
    expect(http.lastRequest.url).toBe('/api/system/info');
  });

  it('tracks what the last Grocy answer says about the connection', async () => {
    const api = TestBed.inject(Api);
    const respond = (status: number) =>
      http.respond({
        kind: 'response',
        response: { status, contentType: 'application/json', body: '{"error_message":"x"}' },
      });
    expect(api.health()).toBe('ok');
    http.respond({ kind: 'network' });
    await api.request(getSystemInfo());
    expect(api.health()).toBe('unreachable');
    http.respond({ kind: 'cancelled' });
    await api.request(getSystemInfo());
    expect(api.health()).toBe('unreachable');
    respond(400);
    await api.request(getSystemInfo());
    expect(api.health()).toBe('ok');
    respond(401);
    await api.request(getSystemInfo());
    expect(api.health()).toBe('unauthorized');
    http.respond({ kind: 'timeout' });
    await api.request(getSystemInfo());
    expect(api.health()).toBe('unreachable');
    respond(500);
    await api.request(getSystemInfo());
    expect(api.health()).toBe('ok');
    respond(502);
    await api.request(getSystemInfo());
    expect(api.health()).toBe('unreachable');
    http.respond(recordedOutcome(systemInfo));
    await api.request(getSystemInfo());
    expect(api.health()).toBe('ok');
  });

  it('exposes the number of slow requests as a signal', async () => {
    vi.useFakeTimers();
    let finish: (outcome: HttpOutcome) => void = () => undefined;
    http.respond(
      new Promise<HttpOutcome>((resolve) => {
        finish = resolve;
      }),
    );
    const api = TestBed.inject(Api);
    const pending = api.request(getSystemInfo());
    expect(api.slowRequests()).toBe(0);
    await vi.advanceTimersByTimeAsync(SLOW_REQUEST_MS);
    expect(api.slowRequests()).toBe(1);
    finish(recordedOutcome(systemInfo));
    await pending;
    expect(api.slowRequests()).toBe(0);
  });
});
