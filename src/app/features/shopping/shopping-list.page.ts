import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { type ProductRecord } from '../../api/grocy/master-data';
import { StockStore } from '../../core/stock/stock.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { ConfirmService } from '../../ui/overlay/confirm.service';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { TransactionDialogs } from '../../ui/transaction/transaction-dialogs.service';
import { ChipComponent } from '../../ui/chip/chip.component';
import { formatAmount } from '../../core/stock/format';
import { ShoppingItemSheetComponent } from './shopping-item-sheet.component';
import { type ShoppingListRow, ShoppingListStore } from './shopping-list.store';

@Component({
  selector: 'pv-shopping-list-page',
  imports: [ButtonComponent, ChipComponent, IconComponent],
  templateUrl: './shopping-list.page.html',
  styleUrl: './shopping-list.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShoppingListPage implements OnDestroy {
  protected readonly store = inject(ShoppingListStore);
  private readonly stock = inject(StockStore);
  private readonly overlays = inject(OverlayService);
  private readonly confirm = inject(ConfirmService);
  private readonly transactions = inject(TransactionDialogs);
  private readonly router = inject(Router);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly query = signal('');
  protected readonly listName = signal('');
  protected readonly creatingList = signal(false);
  protected readonly showListMenu = signal(false);
  protected readonly stockRows = this.stock.items;
  protected readonly suggestions = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    if (query.length < 2) return [];
    return this.store
      .products()
      .filter((product) => product.name.toLocaleLowerCase().includes(query))
      .slice(0, 5);
  });
  protected readonly belowMinimum = computed(() =>
    this.stock
      .rows()
      .filter((row) => row.status === 'belowMin')
      .slice(0, 8),
  );

  constructor() {
    void this.stock.refresh();
    void this.store.loadLists().then(() => {
      const first = this.store.lists()[0];
      if (first) void this.store.openList(first.id);
    });
  }

  ngOnDestroy(): void {
    this.store.stopPolling();
  }

  protected setQuery(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.query.set(event.target.value);
  }

  protected setListName(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.listName.set(event.target.value);
  }

  protected async addProduct(product: ProductRecord): Promise<void> {
    if (await this.store.addProduct(product.id)) this.query.set('');
  }

  protected async addAsNote(): Promise<void> {
    const note = this.query().trim();
    if (await this.store.addNote(note)) this.query.set('');
  }

  protected async submitQuery(event: Event): Promise<void> {
    event.preventDefault();
    const query = this.query().trim().toLocaleLowerCase();
    const exact = this.store
      .products()
      .find((product) => product.name.toLocaleLowerCase() === query);
    if (exact) await this.addProduct(exact);
    else await this.addAsNote();
  }

  protected async quickAdd(productId: number, deficit: number): Promise<void> {
    await this.store.addProduct(productId, Math.max(1, deficit));
  }

  protected inStock(productId: number): string {
    const item = this.stock.items().find((row) => row.productId === productId);
    if (!item) return '0';
    const unit = this.stock.units().get(item.product.quantityUnitStockId);
    return formatAmount(item.amount, unit);
  }

  protected amount(item: ShoppingListRow): string {
    if (item.productId === null) return `×${String(item.amount)}`;
    const product = this.store.products().find((row) => row.id === item.productId);
    const unit = product ? this.stock.units().get(product.quantityUnitStockId) : undefined;
    return formatAmount(item.amount, unit);
  }

  protected async toggle(item: ShoppingListRow, event: Event): Promise<void> {
    if (event.target instanceof HTMLInputElement) {
      const saved = await this.store.setDone(item, event.target.checked);
      if (!saved) event.target.checked = item.done;
    }
  }

  protected async openItem(item: ShoppingListRow, event: Event): Promise<void> {
    const handle = this.overlays.open<boolean, ShoppingListRow>(ShoppingItemSheetComponent, {
      kind: this.android ? 'sheet' : 'drawer',
      label: item.productName ?? item.note ?? 'Shopping list item',
      data: item,
      trigger: event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    });
    if (await handle.closed) await this.store.refresh();
  }

  protected async purchaseAll(): Promise<void> {
    const done = [...this.store.doneItems()];
    for (const item of done) {
      if (item.productId !== null) {
        const purchased = await this.transactions.purchase(item.productId);
        if (!purchased) return;
      }
      if (!(await this.store.removeItem(item.id))) return;
    }
  }

  protected async createList(): Promise<void> {
    const name = this.listName().trim();
    if (name && (await this.store.createList(name))) {
      this.listName.set('');
      this.creatingList.set(false);
    }
  }

  protected async deleteList(): Promise<void> {
    const list = this.store.lists().find((row) => row.id === this.store.currentListId());
    if (!list) return;
    const confirmed = await this.confirm.confirm({
      title: `Delete ${list.name}?`,
      body: `This list has ${String(this.store.items().length)} item${this.store.items().length === 1 ? '' : 's'}. Delete the list and its items?`,
      confirmLabel: 'Delete list',
    });
    if (confirmed) await this.store.deleteList(list.id);
  }

  protected async navigateToProduct(item: ShoppingListRow): Promise<void> {
    if (item.productId !== null) await this.router.navigate(['/stock', item.productId]);
  }
}
