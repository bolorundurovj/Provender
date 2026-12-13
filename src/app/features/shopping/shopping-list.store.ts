import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { type ApiError } from '../../api/core/api-error';
import {
  type ProductRecord,
  type ShoppingList,
  products,
  productGroups,
  shoppingLists,
  type NamedRecord,
} from '../../api/grocy/master-data';
import {
  type ShoppingListItem,
  shoppingListItems,
  shoppingListRows,
} from '../../api/grocy/shopping-list';
import { Api } from '../../api/core/api.service';
import { listObjects, updateObject } from '../../api/grocy/objects';

export const SHOPPING_LIST_POLL_MS = 5_000;

export interface ShoppingListRow extends ShoppingListItem {
  readonly productName: string | null;
  readonly productGroupId: number | null;
  readonly productGroupName: string | null;
}

@Injectable()
export class ShoppingListStore {
  private readonly api = inject(Api);
  private readonly document = inject(DOCUMENT);
  private readonly itemsState = signal<readonly ShoppingListItem[]>([]);
  private readonly productsState = signal<readonly ProductRecord[]>([]);
  private readonly groupsState = signal<readonly NamedRecord[]>([]);
  private readonly loadingState = signal(false);
  private readonly errorState = signal<ApiError | null>(null);
  private readonly pendingDone = signal<ReadonlyMap<number, boolean>>(new Map());
  private timer: ReturnType<typeof setTimeout> | null = null;
  private activeListId: number | null = null;

  readonly lists = signal<readonly ShoppingList[]>([]);
  readonly currentListId = signal<number | null>(null);
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly items = computed<readonly ShoppingListRow[]>(() => {
    const pendingDone = this.pendingDone();
    const productById = new Map(this.productsState().map((product) => [product.id, product]));
    const groupById = new Map(this.groupsState().map((group) => [group.id, group.name]));
    return this.itemsState().map((item) => {
      const product = item.productId === null ? undefined : productById.get(item.productId);
      return {
        ...item,
        done: pendingDone.get(item.id) ?? item.done,
        productName: product?.name ?? null,
        productGroupId: product?.productGroupId ?? null,
        productGroupName: product?.productGroupId
          ? (groupById.get(product.productGroupId) ?? null)
          : null,
      };
    });
  });
  readonly activeItems = computed(() => this.items().filter((item) => !item.done));
  readonly doneItems = computed(() => this.items().filter((item) => item.done));
  readonly groupedItems = computed(() => {
    const groups = new Map<string, ShoppingListRow[]>();
    for (const item of this.activeItems()) {
      const key = item.productGroupName ?? 'Other';
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups].map(([name, items]) => ({ name, items }));
  });

  constructor() {
    const onVisibility = (): void => {
      if (this.document.visibilityState === 'visible' && this.activeListId !== null) {
        void this.refresh();
        this.schedulePoll();
      } else {
        this.cancelPoll();
      }
    };
    this.document.addEventListener('visibilitychange', onVisibility);
    inject(DestroyRef).onDestroy(() => {
      this.cancelPoll();
      this.document.removeEventListener('visibilitychange', onVisibility);
    });
  }

  async loadLists(): Promise<void> {
    const result = await this.api.request(listObjects(shoppingLists));
    if (!result.ok) {
      this.errorState.set(result.error);
      return;
    }
    this.lists.set(result.value);
    this.errorState.set(null);
  }

  async openList(listId: number): Promise<void> {
    this.stopPolling();
    this.activeListId = listId;
    this.currentListId.set(listId);
    await this.loadContext();
    await this.refresh();
    this.schedulePoll();
  }

  stopPolling(): void {
    this.activeListId = null;
    this.currentListId.set(null);
    this.cancelPoll();
  }

  async refresh(): Promise<void> {
    const listId = this.activeListId;
    if (listId === null) return;
    this.loadingState.set(true);
    const result = await this.api.request(shoppingListItems(listId));
    this.loadingState.set(false);
    if (!result.ok) {
      this.errorState.set(result.error);
      return;
    }
    this.errorState.set(null);
    const pendingDone = this.pendingDone();
    this.itemsState.set(
      result.value.map((row) => ({
        ...row,
        done: pendingDone.get(row.id) ?? row.done,
      })),
    );
  }

  async setDone(item: ShoppingListItem, done: boolean): Promise<boolean> {
    const before = item.done;
    this.pendingDone.update((pending) => new Map(pending).set(item.id, done));
    const result = await this.api.request(updateObject(shoppingListRows, item.id, { done }));
    this.pendingDone.update((pending) => {
      const next = new Map(pending);
      next.delete(item.id);
      return next;
    });
    if (!result.ok) {
      this.errorState.set(result.error);
      this.itemsState.update((items) =>
        items.map((row) => (row.id === item.id ? { ...row, done: before } : row)),
      );
      return false;
    }
    await this.refresh();
    return true;
  }

  private async loadContext(): Promise<void> {
    const [productsResult, groupsResult] = await Promise.all([
      this.api.request(listObjects(products)),
      this.api.request(listObjects(productGroups)),
    ]);
    if (productsResult.ok) this.productsState.set(productsResult.value);
    else this.errorState.set(productsResult.error);
    if (groupsResult.ok) this.groupsState.set(groupsResult.value);
    else this.errorState.set(groupsResult.error);
  }

  private schedulePoll(): void {
    this.cancelPoll();
    if (this.activeListId === null || this.document.visibilityState !== 'visible') return;
    this.timer = setTimeout(() => {
      void this.refresh().finally(() => {
        this.schedulePoll();
      });
    }, SHOPPING_LIST_POLL_MS);
  }

  private cancelPoll(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
