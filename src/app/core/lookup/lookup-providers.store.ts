import { Injectable, computed, inject, signal } from '@angular/core';
import {
  BARCODE_LOOKUP_PROVIDERS,
  type LookupProviderDefinition,
  type LookupProviderId,
  isLookupProviderId,
} from '../../api/lookup/lookup-providers';
import { UI_PLATFORM } from '../../platform/platform';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';

export type BarcodeLookupMode = 'provender' | 'grocy';

export interface ConfiguredLookupProvider extends LookupProviderDefinition {
  readonly enabled: boolean;
  readonly available: boolean;
}

interface StoredProviderEntry {
  readonly id: LookupProviderId;
  readonly enabled: boolean;
}

export const LOOKUP_PROVIDERS_KEY = 'provender.barcodeLookupProviders';
export const LOOKUP_MODE_KEY = 'provender.barcodeLookupMode';

function defaultEntries(): readonly StoredProviderEntry[] {
  return BARCODE_LOOKUP_PROVIDERS.map((p) => ({ id: p.id, enabled: p.defaultEnabled }));
}

function parseEntries(raw: string | null): readonly StoredProviderEntry[] {
  if (!raw) return defaultEntries();
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return defaultEntries();
  }
  if (!Array.isArray(decoded)) return defaultEntries();
  const seen = new Set<LookupProviderId>();
  const merged: StoredProviderEntry[] = [];
  for (const item of decoded) {
    if (typeof item !== 'object' || item === null) continue;
    const candidate = item as { id?: unknown; enabled?: unknown };
    if (!isLookupProviderId(candidate.id) || seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    const def = BARCODE_LOOKUP_PROVIDERS.find((p) => p.id === candidate.id);
    merged.push({
      id: candidate.id,
      enabled:
        typeof candidate.enabled === 'boolean' ? candidate.enabled : (def?.defaultEnabled ?? true),
    });
  }
  for (const def of BARCODE_LOOKUP_PROVIDERS) {
    if (!seen.has(def.id)) {
      merged.push({ id: def.id, enabled: def.defaultEnabled });
    }
  }
  return merged;
}

function parseMode(raw: string | null): BarcodeLookupMode {
  return raw === 'grocy' ? 'grocy' : 'provender';
}

const BY_ID = new Map<LookupProviderId, LookupProviderDefinition>(
  BARCODE_LOOKUP_PROVIDERS.map((provider) => [provider.id, provider]),
);

@Injectable({ providedIn: 'root' })
export class LookupProvidersStore {
  private readonly preferences = inject(PREFERENCE_STORE);
  private readonly platform = inject(UI_PLATFORM);
  private readonly entries = signal<readonly StoredProviderEntry[]>(
    parseEntries(this.preferences.get(LOOKUP_PROVIDERS_KEY)),
  );
  private readonly modeState = signal<BarcodeLookupMode>(
    parseMode(this.preferences.get(LOOKUP_MODE_KEY)),
  );

  readonly lookupMode = this.modeState.asReadonly();

  readonly providers = computed<readonly ConfiguredLookupProvider[]>(() =>
    this.entries().flatMap((entry) => {
      const def = BY_ID.get(entry.id);
      if (!def) return [];
      return [
        {
          ...def,
          enabled: entry.enabled,
          available: this.platform === 'android' || def.supportsWeb,
        },
      ];
    }),
  );

  readonly enabledProviders = computed<readonly ConfiguredLookupProvider[]>(() =>
    this.providers().filter((provider) => provider.enabled && provider.available),
  );

  setLookupMode(mode: BarcodeLookupMode): void {
    this.modeState.set(mode);
    this.preferences.set(LOOKUP_MODE_KEY, mode);
  }

  setEnabled(id: LookupProviderId, enabled: boolean): void {
    this.save(this.entries().map((entry) => (entry.id === id ? { ...entry, enabled } : entry)));
  }

  move(fromIndex: number, toIndex: number): void {
    const list = [...this.entries()];
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length
    ) {
      return;
    }
    const [item] = list.splice(fromIndex, 1);
    if (!item) return;
    list.splice(toIndex, 0, item);
    this.save(list);
  }

  resetDefaults(): void {
    this.save(defaultEntries());
  }

  private save(next: readonly StoredProviderEntry[]): void {
    this.entries.set(next);
    this.preferences.set(LOOKUP_PROVIDERS_KEY, JSON.stringify(next));
  }
}
