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
