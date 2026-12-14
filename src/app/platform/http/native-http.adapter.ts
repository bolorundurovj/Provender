import { Injectable, InjectionToken, inject } from '@angular/core';
import {
  CapacitorHttp,
  registerPlugin,
  type HttpOptions,
  type HttpResponse as CapacitorHttpResponse,
} from '@capacitor/core';
import { FORM_CONTENT_TYPE, type HttpOutcome, type HttpPort, type HttpRequest } from './http-port';

export interface NativeHttpPlugin {
  request(options: HttpOptions): Promise<CapacitorHttpResponse>;
}

export const NATIVE_HTTP_PLUGIN = new InjectionToken<NativeHttpPlugin>('NativeHttpPlugin', {
  providedIn: 'root',
  // Wrapped so Angular does not probe the plugin proxy for lifecycle hooks such as ngOnDestroy.
  factory: () => ({ request: (options) => CapacitorHttp.request(options) }),
});

const TIMEOUT_PATTERN = /timeout|timed out/i;

export const LOCAL_NETWORK_ACCESS = new InjectionToken<() => Promise<void>>('LocalNetworkAccess', {
  providedIn: 'root',
  factory: () => {
    const plugin = registerPlugin<{ ensureAccess(): Promise<void> }>('LocalNetwork');
    return () => plugin.ensureAccess();
  },
});

function isLocal(url: string): boolean {
  const host = new URL(url).hostname;
  if (host.startsWith('[')) return /^\[(?:f[cd]|fe[89ab])/i.test(host);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return /^(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01])|169\.254)\./.test(host);
  }
  return (
    host.endsWith('.local') ||
    host.endsWith('.lan') ||
    (!host.includes('.') && host !== 'localhost')
  );
}

@Injectable({ providedIn: 'root' })
export class NativeHttpAdapter implements HttpPort {
  private readonly plugin = inject(NATIVE_HTTP_PLUGIN);
  private readonly access = inject(LOCAL_NETWORK_ACCESS);
  private pending?: Promise<void> | undefined;

  send(request: HttpRequest): Promise<HttpOutcome> {
    if (!request.signal?.aborted && isLocal(request.url)) {
      this.pending ??= this.access().finally(() => {
        this.pending = undefined;
      });
      return this.pending.then(
        () => this.dispatch(request),
        () => ({ kind: 'network' }),
      );
    }
    return this.dispatch(request);
  }

  private dispatch(request: HttpRequest): Promise<HttpOutcome> {
    if (request.signal?.aborted) {
      return Promise.resolve({ kind: 'cancelled' });
    }
    const options: HttpOptions = {
      url: request.url,
      method: request.method,
      headers: { ...request.headers, ...contentTypeHeader(request) },
      responseType: request.binary ? 'arraybuffer' : 'text',
      connectTimeout: request.timeoutMs,
      readTimeout: request.timeoutMs,
      ...(request.body?.type === 'file' ? { dataType: 'file' } : {}),
      ...(request.body ? { data: request.body.value } : {}),
    };
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve({ kind: 'timeout' });
      }, request.timeoutMs);
      request.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve({ kind: 'cancelled' });
        },
        { once: true },
      );
      this.plugin.request(options).then(
        (response) => {
          clearTimeout(timer);
          const data: unknown = response.data;
          resolve({
            kind: 'response',
            response: {
              status: response.status,
              contentType: headerValue(response.headers, 'content-type'),
              body:
                typeof data === 'string'
                  ? data
                  : data === null || data === undefined
                    ? ''
                    : JSON.stringify(data),
            },
          });
        },
        (error: unknown) => {
          clearTimeout(timer);
          const message = error instanceof Error ? error.message : String(error);
          resolve({ kind: TIMEOUT_PATTERN.test(message) ? 'timeout' : 'network' });
        },
      );
    });
  }
}

function contentTypeHeader(request: HttpRequest): Record<string, string> {
  if (request.body?.type === 'file') return { 'Content-Type': request.body.mime };
  if (request.body?.type === 'json') {
    return { 'Content-Type': 'application/json' };
  }
  if (request.body?.type === 'form') {
    return { 'Content-Type': FORM_CONTENT_TYPE };
  }
  return {};
}

function headerValue(headers: Readonly<Record<string, string>>, name: string): string | null {
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return entry ? entry[1] : null;
}
