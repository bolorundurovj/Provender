import { ShoppingCount } from '../../core/shopping/shopping-count';
import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { type ApiError } from '../../api/core/api-error';
import { type ApiRequest } from '../../api/core/api-client';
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
  addMissingProductsToShoppingList,
  addOverdueProductsToShoppingList,
  addProductToShoppingList,
  clearShoppingList,
  shoppingListRows,
} from '../../api/grocy/shopping-list';
import { Api } from '../../api/core/api.service';
import { createObject, deleteObject, listObjects, updateObject } from '../../api/grocy/objects';

export const SHOPPING_LIST_POLL_MS = 5_000;

export interface ShoppingListRow extends ShoppingListItem {
  readonly productName: string | null;
  readonly productGroupId: number | null;
  readonly productGroupName: string | null;
}

@Injectable({ providedIn: 'root' })
export class ShoppingListStore {
  private readonly api = inject(Api);
  private readonly count = inject(ShoppingCount);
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
  readonly products = this.productsState.asReadonly();
  readonly currentListId = signal<number | null>(null);
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly counts = computed(() => {
    const counts = new Map<number, number>();
    for (const row of this.itemsState()) {
      if (!row.done) counts.set(row.listId, (counts.get(row.listId) ?? 0) + 1);
    }
    return counts;
  });

  readonly items = computed<readonly ShoppingListRow[]>(() => {
    const pendingDone = this.pendingDone();
    const productById = new Map(this.productsState().map((product) => [product.id, product]));
    const groupById = new Map(this.groupsState().map((group) => [group.id, group.name]));
    return this.itemsState()
      .filter((row) => row.listId === this.currentListId())
      .map((item) => {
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
    const result = await this.api.request(listObjects(shoppingListRows));
    this.loadingState.set(false);
    if (!result.ok) {
      this.errorState.set(result.error);
      return;
    }
    this.errorState.set(null);
    const pendingDone = this.pendingDone();
    this.count.accept(result.value);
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

  async addProduct(productId: number, amount = 1): Promise<boolean> {
    const listId = this.activeListId;
    if (listId === null) return false;
    const result = await this.api.request(addProductToShoppingList(productId, amount, listId));
    if (!result.ok) {
      this.errorState.set(result.error);
      return false;
    }
    await this.refresh();
    return true;
  }

  async addNote(note: string): Promise<boolean> {
    const listId = this.activeListId;
    if (listId === null || note.trim() === '') return false;
    const result = await this.api.request(
      createObject(shoppingListRows, { note: note.trim(), amount: 1, listId }),
    );
    if (!result.ok) {
      this.errorState.set(result.error);
      return false;
    }
    await this.refresh();
    return true;
  }

  async updateItem(item: ShoppingListItem, amount: number, note: string): Promise<boolean> {
    const result = await this.api.request(
      updateObject(shoppingListRows, item.id, { amount, note }),
    );
    if (!result.ok) {
      this.errorState.set(result.error);
      return false;
    }
    await this.refresh();
    return true;
  }

  async removeItem(itemId: number): Promise<boolean> {
    const result = await this.api.request(deleteObject(shoppingListRows, itemId));
    if (!result.ok) {
      this.errorState.set(result.error);
      return false;
    }
    await this.refresh();
    return true;
  }

  async addMissingProducts(): Promise<boolean> {
    return this.runListAction(addMissingProductsToShoppingList);
  }

  async addOverdueProducts(): Promise<boolean> {
    return this.runListAction(addOverdueProductsToShoppingList);
  }

  async clearDone(): Promise<boolean> {
    const listId = this.activeListId;
    if (listId === null) return false;
    const result = await this.api.request(clearShoppingList(listId, true));
    if (!result.ok) {
      this.errorState.set(result.error);
      return false;
    }
    await this.refresh();
    return true;
  }

  async clearList(): Promise<boolean> {
    const listId = this.activeListId;
    if (listId === null) return false;
    const result = await this.api.request(clearShoppingList(listId));
    if (!result.ok) {
      this.errorState.set(result.error);
      return false;
    }
    await this.refresh();
    return true;
  }

  async createList(name: string): Promise<boolean> {
    const result = await this.api.request(createObject(shoppingLists, { name: name.trim() }));
    if (!result.ok) {
      this.errorState.set(result.error);
      return false;
    }
    await this.loadLists();
    await this.openList(result.value);
    return true;
  }

  async deleteList(listId: number): Promise<boolean> {
    const result = await this.api.request(deleteObject(shoppingLists, listId));
    if (!result.ok) {
      this.errorState.set(result.error);
      return false;
    }
    await this.loadLists();
    const next = this.lists()[0];
    if (next) await this.openList(next.id);
    else this.stopPolling();
    return true;
  }

  private async runListAction(action: (listId: number) => ApiRequest<null>): Promise<boolean> {
    const listId = this.activeListId;
    if (listId === null) return false;
    const result = await this.api.request(action(listId));
    if (!result.ok) {
      this.errorState.set(result.error);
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
