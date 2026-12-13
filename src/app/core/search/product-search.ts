import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type ProductRecord, products } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import { type StockItem } from '../../api/grocy/stock.models';
import { formatAmount } from '../stock/format';
import { type AttentionStatus } from '../stock/stock-selectors';
import { StockStore } from '../stock/stock.store';

export const RESULT_LIMIT = 5;

export interface ProductResult {
  readonly productId: number;
  readonly name: string;
  // Amount and location, like "2 Pots · Fridge".
  readonly summary: string;
  readonly status: AttentionStatus | null;
  // The stock row, when the product has stock to book against.
  readonly item: StockItem | null;
}

// Finds products by name across all of Grocy's products, not only those in stock (R-NAV-5, P2).
@Injectable({ providedIn: 'root' })
export class ProductSearch {
  private readonly api = inject(Api);
  private readonly store = inject(StockStore);
  private readonly catalog = signal<readonly ProductRecord[]>([]);

  async load(): Promise<void> {
    if (this.store.items().length === 0) {
      void this.store.refresh();
    }
    const result = await this.api.request(listObjects(products));
    if (result.ok) {
      this.catalog.set(result.value);
    }
  }

  // Names starting with the query come first; reads signals, so it can back a computed.
  results(query: string): readonly ProductResult[] {
    const text = query.trim().toLocaleLowerCase();
    if (text === '') return [];
    const rows = new Map(this.store.rows().map((row) => [row.item.productId, row]));
    const known =
      this.catalog().length > 0
        ? this.catalog().map((record) => ({
            id: record.id,
            name: record.name,
            locationId: record.locationId,
            unitId: record.quantityUnitStockId,
          }))
        : [...rows.values()].map(({ item }) => ({
            id: item.productId,
            name: item.product.name,
            locationId: item.product.locationId,
            unitId: item.product.quantityUnitStockId,
          }));
    const rank = (name: string): number => (name.toLocaleLowerCase().startsWith(text) ? 0 : 1);
    return known
      .filter((product) => product.name.toLocaleLowerCase().includes(text))
      .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
      .slice(0, RESULT_LIMIT)
      .map((product) => {
        const row = rows.get(product.id);
        const amount = formatAmount(row?.item.amount ?? 0, this.store.units().get(product.unitId));
        const location = this.store.locations().get(product.locationId);
        return {
          productId: product.id,
          name: product.name,
          summary: location ? `${amount} · ${location}` : amount,
          status: row && row.status !== 'ok' ? row.status : null,
          item: row?.item ?? null,
        };
      });
  }
}
