import { Injectable, inject, signal } from '@angular/core';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { ApiClient, type ApiRequest, type ApiRequester } from './api-client';
import { type ApiResult } from './api-error';

@Injectable({ providedIn: 'root' })
export class Api implements ApiRequester {
  private readonly slowCount = signal(0);
  private readonly client = new ApiClient(inject(HTTP_PORT), inject(CONNECTION_SOURCE), {
    onSlowCountChange: (count) => {
      this.slowCount.set(count);
    },
  });

  readonly slowRequests = this.slowCount.asReadonly();

  request<T>(request: ApiRequest<T>): Promise<ApiResult<T>> {
    return this.client.request(request);
  }
}
