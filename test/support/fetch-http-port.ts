import type { HttpOutcome, HttpPort, HttpRequest } from '../../src/app/platform/http/http-port';

export class FetchHttpPort implements HttpPort {
  async send(request: HttpRequest): Promise<HttpOutcome> {
    const headers: Record<string, string> = { ...request.headers };
    let body: string | undefined;
    if (request.body?.type === 'json') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(request.body.value);
    } else if (request.body?.type === 'form') {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(request.body.value).toString();
    }
    const signals = [AbortSignal.timeout(request.timeoutMs)];
    if (request.signal) {
      signals.push(request.signal);
    }
    try {
      const response = await fetch(request.url, {
        method: request.method,
        headers,
        signal: AbortSignal.any(signals),
        ...(body === undefined ? {} : { body }),
      });
      return {
        kind: 'response',
        response: {
          status: response.status,
          contentType: response.headers.get('content-type'),
          body: await response.text(),
        },
      };
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        return { kind: 'timeout' };
      }
      if (request.signal?.aborted) {
        return { kind: 'cancelled' };
      }
      return { kind: 'network' };
    }
  }
}
