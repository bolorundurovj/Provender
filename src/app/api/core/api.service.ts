import { Injectable, inject, signal } from '@angular/core';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { ApiClient, type ApiRequest, type ApiRequester } from './api-client';
import { type ApiResult } from './api-error';

// What the last answer from Grocy says about the connection (R-CON-3, States S2).
export type ConnectionHealth = 'ok' | 'unauthorized' | 'unreachable';

const UNREACHABLE = new Set(['Network', 'Timeout']);
// Errors that came with an answer from Grocy, so the server is reachable and the key accepted.
const ANSWERED = new Set(['Validation', 'NotFound', 'Forbidden', 'ServerError']);
const GATEWAY = new Set([502, 503, 504]);

@Injectable({ providedIn: 'root' })
export class Api implements ApiRequester {
  private readonly slowCount = signal(0);
  private readonly healthState = signal<ConnectionHealth>('ok');
  private readonly client = new ApiClient(inject(HTTP_PORT), inject(CONNECTION_SOURCE), {
    onSlowCountChange: (count) => {
      this.slowCount.set(count);
    },
  });

  readonly slowRequests = this.slowCount.asReadonly();
  readonly health = this.healthState.asReadonly();

  async request<T>(request: ApiRequest<T>): Promise<ApiResult<T>> {
    const result = await this.client.request(request);
    if (request.service === 'grocy') {
      const error = result.ok ? null : result.error;
      // A proxy in front of Grocy answers 502, 503 or 504 when Grocy itself is down.
      const gateway = error?.kind === 'ServerError' && GATEWAY.has(error.status);
      if (error === null || (ANSWERED.has(error.kind) && !gateway)) {
        this.healthState.set('ok');
      } else if (error.kind === 'Unauthorized') {
        this.healthState.set('unauthorized');
      } else if (UNREACHABLE.has(error.kind) || gateway) {
        this.healthState.set('unreachable');
      }
    }
    return result;
  }
}
