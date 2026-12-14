import { Injectable, computed, inject, signal } from '@angular/core';
import { StockStore } from '../../core/stock/stock.store';
import { NO_FILTERS, filterRows } from '../../core/stock/stock-selectors';
import { type Location } from '../../api/grocy/master-data';

interface PlaceStock {
  place: Location;
  ids: ReadonlySet<number> | null;
}

@Injectable()
export class LocationsStore {
  private readonly stock = inject(StockStore);
  private readonly entries = signal<readonly PlaceStock[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly cards = computed(() => {
    const due = new Set(
      filterRows(this.stock.rows(), { ...NO_FILTERS, status: 'attention' }).map(
        (row) => row.item.productId,
      ),
    );
    return this.entries().map(({ place, ids }) => ({
      ...place,
      ids,
      warning: ids ? [...ids].filter((id) => due.has(id)).length : 0,
    }));
  });
  async load(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.failed.set(false);
    try {
      await this.stock.refresh();
      const places = this.stock.places();
      if (!places || this.stock.error()) {
        this.failed.set(true);
        return;
      }
      this.entries.set(
        await Promise.all(
          places.map(async (place) => ({ place, ids: await this.stock.productsAt(place.id) })),
        ),
      );
    } finally {
      this.loading.set(false);
    }
  }
  select(locationId: number, productIdsAtLocation: ReadonlySet<number>): void {
    this.stock.filters.set({ ...NO_FILTERS, locationId, productIdsAtLocation });
  }
}
