import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { TimeoutError, timeout } from 'rxjs';
import { FORM_CONTENT_TYPE, type HttpOutcome, type HttpPort, type HttpRequest } from './http-port';

@Injectable({ providedIn: 'root' })
export class WebHttpAdapter implements HttpPort {
  private readonly http = inject(HttpClient);

  send(request: HttpRequest): Promise<HttpOutcome> {
    return new Promise((resolve) => {
      if (request.signal?.aborted) {
        resolve({ kind: 'cancelled' });
        return;
      }
      let headers = new HttpHeaders(request.headers);
      let body: unknown = null;
      if (request.body?.type === 'json') {
        body = request.body.value;
      } else if (request.body?.type === 'form') {
        headers = headers.set('Content-Type', FORM_CONTENT_TYPE);
        body = new URLSearchParams(request.body.value).toString();
      }
      const subscription = this.http
        .request(request.method, request.url, {
          body,
          headers,
          observe: 'response',
          responseType: 'text',
        })
        .pipe(timeout(request.timeoutMs))
        .subscribe({
          next: (response) => {
            resolve({
              kind: 'response',
              response: {
                status: response.status,
                contentType: response.headers.get('content-type'),
                body: response.body ?? '',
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
