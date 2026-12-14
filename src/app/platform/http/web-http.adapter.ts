import {
  type HttpResponse,
  HttpClient,
  HttpErrorResponse,
  HttpHeaders,
} from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { type Observable, TimeoutError, timeout } from 'rxjs';
import { FORM_CONTENT_TYPE, type HttpOutcome, type HttpPort, type HttpRequest } from './http-port';
import { HttpPolicy } from './http-policy';

@Injectable({ providedIn: 'root' })
export class WebHttpAdapter implements HttpPort {
  private readonly http = inject(HttpClient);
  private readonly policy = inject(HttpPolicy);

  send(request: HttpRequest): Promise<HttpOutcome> {
    return new Promise((resolve) => {
      if (request.signal?.aborted) {
        resolve({ kind: 'cancelled' });
        return;
      }
      if (!this.policy.isAllowed(request.url)) {
        resolve({ kind: 'network' });
        return;
      }
      let headers = new HttpHeaders(request.headers);
      let body: unknown = null;
      if (request.body?.type === 'json') {
        body = request.body.value;
      } else if (request.body?.type === 'file') {
        headers = headers.set('Content-Type', request.body.mime);
        body = Uint8Array.from(atob(request.body.value), (ch) => ch.charCodeAt(0)).buffer;
      } else if (request.body?.type === 'form') {
        headers = headers.set('Content-Type', FORM_CONTENT_TYPE);
        body = new URLSearchParams(request.body.value).toString();
      }
      const options = { body, headers, observe: 'response' as const };
      const source: Observable<HttpResponse<string | ArrayBuffer>> = request.binary
        ? this.http.request(request.method, request.url, {
            ...options,
            responseType: 'arraybuffer',
          })
        : this.http.request(request.method, request.url, { ...options, responseType: 'text' });
      const subscription = source.pipe(timeout(request.timeoutMs)).subscribe({
        next: (response) => {
          resolve({
            kind: 'response',
            response: {
              status: response.status,
              contentType: response.headers.get('content-type'),
              body:
                response.body instanceof ArrayBuffer
                  ? encodeBytes(response.body)
                  : (response.body ?? ''),
            },
          });
        },
        error: (error: unknown) => {
          resolve(classifyError(error));
        },
      });
      request.signal?.addEventListener(
        'abort',
        () => {
          subscription.unsubscribe();
          resolve({ kind: 'cancelled' });
        },
        { once: true },
      );
    });
  }
}

function classifyError(error: unknown): HttpOutcome {
  if (error instanceof TimeoutError) {
    return { kind: 'timeout' };
  }
  if (error instanceof HttpErrorResponse && error.status > 0) {
    return {
      kind: 'response',
      response: {
        status: error.status,
        contentType: error.headers.get('content-type'),
        body: typeof error.error === 'string' ? error.error : '',
      },
    };
  }
  return { kind: 'network' };
}

function encodeBytes(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
