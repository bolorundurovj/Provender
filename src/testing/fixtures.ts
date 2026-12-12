import type { HttpOutcome, HttpPort, HttpRequest } from '../app/platform/http/http-port';

export interface RecordedFixture {
  readonly request: { readonly method: string; readonly path: string };
  readonly response: {
    readonly status: number;
    readonly contentType?: string | null;
    readonly body: unknown;
  };
}

const HTML = 'text/html; charset=UTF-8';
const JSON_TYPE = 'application/json';

export function recordedOutcome(fixture: RecordedFixture): HttpOutcome {
  const { body, status } = fixture.response;
  const isText = typeof body === 'string';
  return {
    kind: 'response',
    response: {
      status,
      contentType: fixture.response.contentType ?? (isText ? HTML : JSON_TYPE),
      body: typeof body === 'string' ? body : body === null ? '' : JSON.stringify(body),
    },
  };
}

export class FakeHttpPort implements HttpPort {
  readonly requests: HttpRequest[] = [];
  private readonly queue: (HttpOutcome | Promise<HttpOutcome>)[] = [];

  respond(...outcomes: (HttpOutcome | Promise<HttpOutcome>)[]): this {
    this.queue.push(...outcomes);
    return this;
  }

  send(request: HttpRequest): Promise<HttpOutcome> {
    this.requests.push(request);
    const next = this.queue.shift();
    if (!next) {
      return Promise.reject(
        new Error(`No fake response queued for ${request.method} ${request.url}`),
      );
    }
    return Promise.resolve(next);
  }

  get lastRequest(): HttpRequest {
    const request = this.requests.at(-1);
    if (!request) {
      throw new Error('No request was sent');
    }
    return request;
  }
}
