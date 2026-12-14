import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type ApiError } from '../../api/core/api-error';
import {
  type Location,
  locations,
  productGroups,
  quantityUnits,
} from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import {
  getLocationEntries,
  getProductDetails,
  getStock,
  getVolatileStock,
} from '../../api/grocy/stock';
import {
  type ProductDetails,
  type StockItem,
  type VolatileStock,
} from '../../api/grocy/stock.models';
import { getSystemConfig } from '../../api/grocy/system';
import { DEFAULT_DUE_SOON_DAYS, getDueSoonDays } from '../../api/grocy/user';
import { CLOCK, localIsoDate } from '../clock/clock';
import { TransactionCoordinator } from '../transactions/transaction-coordinator';
import { type UnitName } from './format';
import {
  NO_FILTERS,
  type StockFilters,
  countByStatus,
  filterRows,
  groupRows,
  limitDueSoon,
  statusCounts,
  stockRows,
} from './stock-selectors';
import { StockCache } from './stock-cache';

export const FOCUS_REFRESH_AFTER_MS = 30_000;

export interface StockSnapshot {
  readonly items: readonly StockItem[];
  readonly volatile: VolatileStock | null;
  readonly groups: readonly (readonly [number, string])[];
  readonly locations: readonly (readonly [number, string])[];
  readonly units: readonly (readonly [number, UnitName])[];
  readonly currency?: string | null;
  readonly dueSoonDays: number;
  readonly savedAt: string;
}

@Injectable({ providedIn: 'root' })
export class StockStore {
  private readonly api = inject(Api);
  private readonly now = inject(CLOCK);
  private readonly cache = inject(StockCache);
  private readonly itemsState = signal<readonly StockItem[]>([]);
  private readonly volatileState = signal<VolatileStock | null>(null);
  private readonly detailsState = signal<ReadonlyMap<number, ProductDetails>>(new Map());
  private readonly groupNames = signal<ReadonlyMap<number, string>>(new Map());
  private readonly locationNames = signal<ReadonlyMap<number, string>>(new Map());
  private readonly unitNames = signal<ReadonlyMap<number, UnitName>>(new Map());
  private readonly currencyState = signal<string | null>(null);
  private readonly dueSoonDaysState = signal(DEFAULT_DUE_SOON_DAYS);
  private readonly loadingState = signal(false);
  private readonly errorState = signal<ApiError | null>(null);
  private readonly lastUpdatedState = signal<Date | null>(null);
  private readonly fromSnapshotState = signal(false);
  private refreshing: Promise<void> | null = null;

  readonly places = signal<readonly Location[] | null>(null);
  async productsAt(locationId: number): Promise<ReadonlySet<number> | null> {
    const entries = await this.api.request(getLocationEntries(locationId));
    return entries.ok
      ? new Set(entries.value.filter((entry) => entry.amount > 0).map((entry) => entry.productId))
      : null;
  }
  private async refreshSelectedLocation(): Promise<void> {
    const selected = this.filters();
    if (selected.locationId === null || !selected.productIdsAtLocation) return;
    const ids = await this.productsAt(selected.locationId);
    if (ids)
      this.filters.update((current) =>
        current.locationId === selected.locationId
          ? { ...current, productIdsAtLocation: ids }
          : current,
      );
  }
  readonly filters = signal<StockFilters>(NO_FILTERS);
  readonly items = this.itemsState.asReadonly();
  // Recomputed whenever stock is reloaded, so the date moves on with each refresh.
  private readonly today = computed(() => {
    this.lastUpdatedState();
    return localIsoDate(this.now());
  });
  readonly volatile = computed(() =>
    limitDueSoon(this.volatileState(), this.today(), this.dueSoonDaysState()),
  );
  readonly details = this.detailsState.asReadonly();
  readonly locations = this.locationNames.asReadonly();
  readonly productGroups = this.groupNames.asReadonly();
  readonly units = this.unitNames.asReadonly();
  readonly currency = this.currencyState.asReadonly();
  readonly dueSoonDays = this.dueSoonDaysState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly lastUpdated = this.lastUpdatedState.asReadonly();
  readonly stale = computed(
    () =>
      this.fromSnapshotState() || (this.errorState() !== null && this.lastUpdatedState() !== null),
  );

  readonly counts = computed(() => statusCounts(this.volatile()));
  readonly rows = computed(() =>
    stockRows(this.itemsState(), this.volatile(), this.today(), this.dueSoonDaysState()),
  );
  readonly filteredRows = computed(() => filterRows(this.rows(), this.filters()));
  readonly filterCounts = computed(() =>
    countByStatus(filterRows(this.rows(), { ...this.filters(), status: null })),
  );
  readonly groupedRows = computed(() => groupRows(this.filteredRows(), this.groupNames()));

  constructor() {
    void this.restoreCached();
    const stop = inject(TransactionCoordinator).onChange((change) => {
      void this.refreshProduct(change.productId);
    });
    const document = inject(DOCUMENT);
    const onVisible = (): void => {
      if (document.visibilityState === 'visible' && this.isOld()) {
        void this.refresh();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      stop();
      document.removeEventListener('visibilitychange', onVisible);
    });
  }

  refresh(): Promise<void> {
    this.refreshing ??= this.load().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  async refreshProduct(productId: number): Promise<void> {
    const [details, volatile] = await Promise.all([
      this.api.request(getProductDetails(productId)),
      this.api.request(getVolatileStock(this.dueSoonDaysState())),
    ]);
    if (details.ok) {
      const value = details.value;
      this.detailsState.update((map) => new Map(map).set(productId, value));
      this.itemsState.update((items) => this.mergeItem(items, value));
    }
    await this.refreshSelectedLocation();
    if (volatile.ok) {
      this.volatileState.set(volatile.value);
    }
  }

  async loadProduct(productId: number): Promise<ProductDetails | null> {
    const result = await this.api.request(getProductDetails(productId));
    if (!result.ok) {
      this.errorState.set(result.error);
      return null;
    }
    const value = result.value;
    this.detailsState.update((map) => new Map(map).set(productId, value));
    return value;
  }

  snapshot(): StockSnapshot | null {
    const updated = this.lastUpdatedState();
    if (!updated) {
      return null;
    }
    return {
      items: this.itemsState(),
      volatile: this.volatileState(),
      groups: [...this.groupNames()],
      locations: [...this.locationNames()],
      units: [...this.unitNames()],
      currency: this.currencyState(),
      dueSoonDays: this.dueSoonDaysState(),
      savedAt: updated.toISOString(),
    };
  }

  restore(snapshot: StockSnapshot): void {
    this.itemsState.set(snapshot.items);
    this.volatileState.set(snapshot.volatile);
    this.groupNames.set(new Map(snapshot.groups));
    this.locationNames.set(new Map(snapshot.locations));
    this.unitNames.set(new Map(snapshot.units));
    this.currencyState.set(snapshot.currency ?? null);
    this.dueSoonDaysState.set(snapshot.dueSoonDays);
    this.lastUpdatedState.set(new Date(snapshot.savedAt));
    this.fromSnapshotState.set(true);
  }

  private async load(): Promise<void> {
    this.loadingState.set(true);
    try {
      const days = await this.api.request(getDueSoonDays());
      const dueSoonDays = days.ok ? days.value : this.dueSoonDaysState();
      const [stock, volatile, groups, places, units, config] = await Promise.all([
        this.api.request(getStock()),
        this.api.request(getVolatileStock(dueSoonDays)),
        this.api.request(listObjects(productGroups)),
        this.api.request(listObjects(locations)),
        this.api.request(listObjects(quantityUnits)),
        this.api.request(getSystemConfig()),
      ]);
      if (!stock.ok || !volatile.ok) {
        this.errorState.set(stock.ok ? (volatile.ok ? null : volatile.error) : stock.error);
        return;
      }
      this.dueSoonDaysState.set(dueSoonDays);
      this.itemsState.set(stock.value);
      this.volatileState.set(volatile.value);
      if (groups.ok) {
        this.groupNames.set(new Map(groups.value.map((group) => [group.id, group.name])));
      }
      this.places.set(places.ok ? places.value.filter((place) => place.active) : null);
      if (places.ok) {
        this.locationNames.set(new Map(places.value.map((place) => [place.id, place.name])));
      }
      if (units.ok) {
        this.unitNames.set(
          new Map(
            units.value.map((unit) => [unit.id, { name: unit.name, namePlural: unit.namePlural }]),
          ),
        );
      }
      if (config.ok) {
        this.currencyState.set(config.value.currency);
      }
      await this.refreshSelectedLocation();
      this.errorState.set(null);
      this.fromSnapshotState.set(false);
      this.lastUpdatedState.set(this.now());
      // Only a complete load is kept: a cached overview without names would read wrongly later.
      const snapshot = this.snapshot();
      if (snapshot && groups.ok && places.ok && units.ok) {
        void this.cache.write(snapshot);
      }
    } finally {
      this.loadingState.set(false);
    }
  }

  // Shows the stock last loaded on this device until a fresh load arrives (R-CON-4).
  private async restoreCached(): Promise<void> {
    const snapshot = await this.cache.read();
    if (snapshot && this.lastUpdatedState() === null) {
      this.restore(snapshot);
    }
  }

  private mergeItem(items: readonly StockItem[], details: ProductDetails): readonly StockItem[] {
    const updated: StockItem = {
      productId: details.product.id,
      product: details.product,
      amount: details.stockAmount,
      amountOpened: details.stockAmountOpened,
      amountAggregated: details.stockAmount,
      value: details.stockValue,
      nextDueDate: details.nextDueDate,
    };
    const exists = items.some((item) => item.productId === updated.productId);
    if (updated.amount <= 0) {
      return items.filter((item) => item.productId !== updated.productId);
    }
    return exists
      ? items.map((item) => (item.productId === updated.productId ? updated : item))
      : [...items, updated];
  }

  private isOld(): boolean {
    const updated = this.lastUpdatedState();
    return !updated || this.now().getTime() - updated.getTime() > FOCUS_REFRESH_AFTER_MS;
  }
}
