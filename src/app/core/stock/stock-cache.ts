import { Injectable, inject } from '@angular/core';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { type StockSnapshot } from './stock.store';

export const STOCK_CACHE_KEY = 'provender.stock-snapshot';

interface CachedStock {
  readonly server: string;
  readonly snapshot: StockSnapshot;
}

function isSnapshot(value: unknown): value is StockSnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const snapshot = value as Record<string, unknown>;
  return (
    Array.isArray(snapshot['items']) &&
    Array.isArray(snapshot['groups']) &&
    Array.isArray(snapshot['locations']) &&
    Array.isArray(snapshot['units']) &&
    typeof snapshot['dueSoonDays'] === 'number' &&
    typeof snapshot['savedAt'] === 'string' &&
    !Number.isNaN(Date.parse(snapshot['savedAt']))
  );
}

// The last loaded stock overview, kept on this device for reading while Grocy cannot be reached
// (R-CON-4). It belongs to one server and always carries the time it was loaded.
@Injectable({ providedIn: 'root' })
export class StockCache {
  private readonly store = inject(PREFERENCE_STORE);
  private readonly connection = inject(CONNECTION_SOURCE);

  async read(): Promise<StockSnapshot | null> {
    const server = await this.server();
    const text = this.store.get(STOCK_CACHE_KEY);
    if (server === null || text === null) return null;
    let cached: unknown;
    try {
      cached = JSON.parse(text);
    } catch {
      return null;
    }
    if (typeof cached !== 'object' || cached === null) return null;
    const { server: owner, snapshot } = cached as Partial<CachedStock>;
    return owner === server && isSnapshot(snapshot) ? snapshot : null;
  }

  async write(snapshot: StockSnapshot): Promise<void> {
    const server = await this.server();
    if (server === null) return;
    const cached: CachedStock = { server, snapshot };
    this.store.set(STOCK_CACHE_KEY, JSON.stringify(cached));
  }

  private async server(): Promise<string | null> {
    const config = await this.connection.current();
    return config?.grocy.baseUrl ?? null;
  }
}
