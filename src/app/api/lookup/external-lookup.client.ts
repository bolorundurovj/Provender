import { Injectable, inject } from '@angular/core';
import type { ExternalProduct } from '../grocy/stock.models';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM } from '../../platform/platform';
import {
  type LookupProviderDefinition,
  buildLookupUrl,
  parseLookupResponse,
} from './lookup-providers';

export type ExternalLookupResult =
  | { readonly status: 'found'; readonly product: ExternalProduct }
  | { readonly status: 'not-found' }
  | { readonly status: 'error' }
  | { readonly status: 'unsupported' };

const LOOKUP_TIMEOUT_MS = 5000;

// Queries keyless public barcode databases directly via HTTP_PORT.
// Never sends Grocy credentials, cookies, or server headers.
@Injectable({ providedIn: 'root' })
export class ExternalLookupClient {
  private readonly http = inject(HTTP_PORT);
  private readonly platform = inject(UI_PLATFORM);

  async lookup(
    provider: LookupProviderDefinition,
    barcode: string,
    signal?: AbortSignal,
  ): Promise<ExternalLookupResult> {
    if (this.platform === 'web' && !provider.supportsWeb) {
      return { status: 'unsupported' };
    }
    const headers: Readonly<Record<string, string>> =
      this.platform === 'android' ? { Accept: 'application/json', 'User-Agent': 'Provender' } : {};
    const outcome = await this.http.send({
      method: 'GET',
      url: buildLookupUrl(provider, barcode),
      headers,
      timeoutMs: LOOKUP_TIMEOUT_MS,
      ...(signal ? { signal } : {}),
    });
    if (outcome.kind !== 'response') {
      return { status: 'error' };
    }
    const { status, body } = outcome.response;
    if (status === 404) {
      return { status: 'not-found' };
    }
    if (status < 200 || status >= 300) {
      return { status: 'error' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return { status: 'error' };
    }
    const product = parseLookupResponse(provider, barcode, parsed);
    return product ? { status: 'found', product } : { status: 'not-found' };
  }
}
