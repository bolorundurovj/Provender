import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FakeHttpPort } from '../../../testing/fixtures';
import { ApiClient } from '../../api/core/api-client';
import { describeApiError } from '../../api/core/api-error';
import { getSystemInfo } from '../../api/grocy/system';
import { SECRET_STORE } from '../../platform/secure-storage/secret-store';
import { CONNECTION_KEY, CredentialStore } from '../credentials/credential-store';
import { REDACTED, describeError, redact } from './redact';
import { RedactingErrorHandler } from './redacting-error-handler';

const GROCY_KEY = 'grocy-key-0123456789';
const BB_KEY = 'bb-key-0123456789';

describe('redact', () => {
  it('removes known secrets wherever they appear', () => {
    expect(redact(`failed with ${GROCY_KEY} and ${GROCY_KEY}`, [GROCY_KEY])).toBe(
      `failed with ${REDACTED} and ${REDACTED}`,
    );
  });

  it('removes key parameters even when the secret is not known', () => {
    expect(
      redact('GET /api/system/info?GROCY-API-KEY=abc123&x=1 apikey=zzz BBUDDY-API-KEY: qqq', []),
    ).toBe(
      `GET /api/system/info?GROCY-API-KEY=${REDACTED}&x=1 apikey=${REDACTED} BBUDDY-API-KEY: ${REDACTED}`,
    );
  });

  it('ignores secrets too short to be keys', () => {
    expect(redact('value 1234', ['1234'])).toBe('value 1234');
  });

  it('describes errors, strings and other values', () => {
    const error = new Error('boom');
    expect(describeError(error)).toContain('boom');
    const stackless = new Error('quiet');
    Object.defineProperty(stackless, 'stack', { value: undefined });
    expect(describeError(stackless)).toBe('Error: quiet');
    expect(describeError('text')).toBe('text');
    expect(describeError({ key: GROCY_KEY })).toBe(`{"key":"${GROCY_KEY}"}`);
    expect(describeError(undefined)).toBe('undefined');
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    expect(describeError(circular)).toBe('[object Object]');
  });
});

describe('RedactingErrorHandler', () => {
  beforeEach(() => {
    const values = new Map([
      [
        CONNECTION_KEY,
        JSON.stringify({
          grocy: { baseUrl: 'https://g', apiKey: GROCY_KEY },
          barcodeBuddy: { baseUrl: 'https://b', apiKey: BB_KEY },
        }),
      ],
    ]);
    TestBed.configureTestingModule({
      providers: [
        { provide: ErrorHandler, useClass: RedactingErrorHandler },
        {
          provide: SECRET_STORE,
          useValue: {
            get: (key: string) => Promise.resolve(values.get(key) ?? null),
            set: () => Promise.resolve(),
            remove: () => Promise.resolve(),
          },
        },
      ],
    });
  });

  it('never logs a stored API key', async () => {
    await TestBed.inject(CredentialStore).current();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.inject(ErrorHandler).handleError(
      new Error(`Request with ${GROCY_KEY} and ${BB_KEY} failed`),
    );
    const logged = log.mock.calls.flat().join(' ');
    expect(logged).toContain('failed');
    expect(logged).not.toContain(GROCY_KEY);
    expect(logged).not.toContain(BB_KEY);
    log.mockRestore();
  });

  it('logs API errors without the key', async () => {
    const credentials = TestBed.inject(CredentialStore);
    const client = new ApiClient(new FakeHttpPort().respond({ kind: 'network' }), credentials);
    const result = await client.request(getSystemInfo());
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.inject(ErrorHandler).handleError(result.ok ? null : describeApiError(result.error));
    expect(log.mock.calls.flat().join(' ')).not.toContain(GROCY_KEY);
    log.mockRestore();
  });
});
