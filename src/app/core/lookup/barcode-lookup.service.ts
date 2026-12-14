import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { lookupExternalBarcode } from '../../api/grocy/stock';
import type { ExternalProduct } from '../../api/grocy/stock.models';
import { getSystemConfig, lookupPluginName } from '../../api/grocy/system';
import { ExternalLookupClient } from '../../api/lookup/external-lookup.client';
import { type BarcodeLookupMode, LookupProvidersStore } from './lookup-providers.store';

export interface LookupAttempt {
  readonly id: string;
  readonly name: string;
  readonly status: 'matched' | 'not-found' | 'error' | 'skipped';
  readonly detail?: string;
}

export interface BarcodeLookupOutcome {
  readonly match: ExternalProduct | null;
  readonly source: string | null;
  readonly origin: 'grocy' | 'fallback' | null;
  readonly note: string | null;
  readonly grocyPlugin: string | null;
  readonly attempts: readonly LookupAttempt[];
}

export interface BarcodeLookupOptions {
  readonly mode?: BarcodeLookupMode;
  readonly signal?: AbortSignal;
  readonly onProgress?: (label: string) => void;
}

const GROCY_OFF_PLUGIN = 'OpenFoodFactsBarcodeLookupPlugin';

@Injectable({ providedIn: 'root' })
export class BarcodeLookupService {
  private readonly api = inject(Api);
  private readonly client = inject(ExternalLookupClient);
  private readonly store = inject(LookupProvidersStore);

  async lookup(barcode: string, options: BarcodeLookupOptions = {}): Promise<BarcodeLookupOutcome> {
    const mode = options.mode ?? this.store.lookupMode();
    const signal = options.signal;
    const attempts: LookupAttempt[] = [];
    options.onProgress?.('Grocy');

    const [grocyResult, configResult] = await Promise.all([
      this.api.request({ ...lookupExternalBarcode(barcode), ...(signal ? { signal } : {}) }),
      this.api.request({ ...getSystemConfig(), ...(signal ? { signal } : {}) }),
    ]);
    const rawPlugin = configResult.ok ? configResult.value.barcodeLookupPlugin : '';
    const grocyPlugin = lookupPluginName(rawPlugin);

    if (signal?.aborted) {
      return emptyOutcome(grocyPlugin, attempts);
    }

    if (grocyResult.ok && grocyResult.value?.barcode === barcode) {
      const label = grocyPlugin ?? 'Grocy';
      attempts.push({
        id: 'grocy',
        name: grocyPlugin ? `Grocy (${grocyPlugin})` : 'Grocy',
        status: 'matched',
      });
      return {
        match: grocyResult.value,
        source: grocyPlugin,
        origin: 'grocy',
        note: grocyPlugin ? `Matched via Grocy (${label})` : 'Matched via Grocy',
        grocyPlugin,
        attempts,
      };
    }

    attempts.push({
      id: 'grocy',
      name: grocyPlugin ? `Grocy (${grocyPlugin})` : 'Grocy',
      status: grocyResult.ok ? 'not-found' : 'error',
      ...(grocyResult.ok ? {} : { detail: 'Lookup request failed' }),
    });

    if (mode === 'grocy') {
      return emptyOutcome(grocyPlugin, attempts);
    }

    const grocyCheckedOff = grocyResult.ok && rawPlugin === GROCY_OFF_PLUGIN;

    for (const provider of this.store.providers()) {
      if (signal?.aborted) {
        return emptyOutcome(grocyPlugin, attempts);
      }
      if (!provider.enabled) {
        attempts.push({
          id: provider.id,
          name: provider.name,
          status: 'skipped',
          detail: 'Disabled',
        });
        continue;
      }
      if (!provider.available) {
        attempts.push({
          id: provider.id,
          name: provider.name,
          status: 'skipped',
          detail: 'Android only (browser CORS)',
        });
        continue;
      }
      if (provider.id === 'open-food-facts' && grocyCheckedOff) {
        attempts.push({
          id: provider.id,
          name: provider.name,
          status: 'skipped',
          detail: 'Already checked by Grocy',
        });
        continue;
      }
      options.onProgress?.(provider.name);
      const outcome = await this.client.lookup(provider, barcode, signal);
      if (signal?.aborted) {
        return emptyOutcome(grocyPlugin, attempts);
      }
      if (outcome.status === 'found') {
        attempts.push({ id: provider.id, name: provider.name, status: 'matched' });
        return {
          match: outcome.product,
          source: provider.name,
          origin: 'fallback',
          note: `Matched via ${provider.name}`,
          grocyPlugin,
          attempts,
        };
      }
      attempts.push({
        id: provider.id,
        name: provider.name,
        status: outcome.status === 'not-found' ? 'not-found' : 'error',
      });
    }

    return emptyOutcome(grocyPlugin, attempts);
  }
}

function emptyOutcome(
  grocyPlugin: string | null,
  attempts: readonly LookupAttempt[],
): BarcodeLookupOutcome {
  return { match: null, source: null, origin: null, note: null, grocyPlugin, attempts };
}
