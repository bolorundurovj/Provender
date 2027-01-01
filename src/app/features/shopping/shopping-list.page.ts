import { PageActions } from '../../core/navigation/page-actions.service';
import { ProductPictureComponent } from '../../ui/product-picture/product-picture.component';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  DestroyRef,
  effect,
  viewChild,
  type TemplateRef,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { DEFAULT_SHOPPING_LIST } from '../../api/grocy/shopping-list';
import type { OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { type ProductRecord } from '../../api/grocy/master-data';
import { StockStore } from '../../core/stock/stock.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { ConfirmService } from '../../ui/overlay/confirm.service';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { ChipComponent } from '../../ui/chip/chip.component';
import { formatAmount } from '../../core/stock/format';
import { NewShoppingListDialogComponent } from './new-shopping-list-dialog.component';
import { PutAwaySheetComponent } from './put-away-sheet.component';
import { ShoppingItemSheetComponent } from './shopping-item-sheet.component';
import { type ShoppingListRow, ShoppingListStore } from './shopping-list.store';

@Component({
  selector: 'pv-shopping-list-page',
  imports: [
    ProductPictureComponent,
    ButtonComponent,
    ChipComponent,
    IconComponent,
    NgTemplateOutlet,
  ],
  templateUrl: './shopping-list.page.html',
  styleUrls: [
    './shopping-list.page.scss',
    './shopping-list.sidebar.scss',
    './shopping-list.suggestions.scss',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShoppingListPage implements OnDestroy {
  protected readonly store = inject(ShoppingListStore);
  private readonly stock = inject(StockStore);
  private readonly overlays = inject(OverlayService);
  private readonly confirm = inject(ConfirmService);
  private readonly router = inject(Router);
  protected readonly defaultListId = DEFAULT_SHOPPING_LIST;
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly query = signal('');
  private readonly header = viewChild.required<TemplateRef<unknown>>('header');
  protected readonly menu = signal<'lists' | 'actions' | null>(null);
  protected toggleMenu(panel: 'lists' | 'actions'): void {
    this.menu.update((current) => (current === panel ? null : panel));
  }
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
      .filter(
        (row) =>
          row.status === 'belowMin' &&
          !this.store.activeItems().some((item) => item.productId === row.item.productId),
      )
      .slice(0, 8),
  );

  constructor() {
    const pageActions = inject(PageActions);
    const destroy = inject(DestroyRef);
    if (this.android)
      effect(() => {
        pageActions.show(this.header(), destroy);
      });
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

  protected pictureName(id: number): string | null {
    return this.stock.items().find((row) => row.productId === id)?.product.pictureFileName ?? null;
  }
  protected inStock(productId: number): string {
    const item = this.stock.items().find((row) => row.productId === productId);
    const product = item?.product ?? this.store.products().find((row) => row.id === productId);
    const unit = product ? this.stock.units().get(product.quantityUnitStockId) : undefined;
    return formatAmount(item?.amount ?? 0, unit);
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
      kind: this.android ? 'sheet' : 'dialog',
      dialogLayout: 'editor',
      label: item.productName ?? item.note ?? 'Shopping list item',
      data: item,
      trigger: event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    });
    if (await handle.closed) await this.store.refresh();
  }

  protected purchaseAll(event: Event): void {
    const done = this.store.doneItems();
    if (done.length === 0) return;
    this.overlays.open<boolean, readonly ShoppingListRow[]>(PutAwaySheetComponent, {
      kind: this.android ? 'sheet' : 'dialog',
      dialogLayout: 'editor',
      label: 'Add done items to stock',
      data: [...done],
      trigger: event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    });
  }

  protected openNewList(event: Event): void {
    this.overlays.open<boolean>(NewShoppingListDialogComponent, {
      kind: this.android ? 'sheet' : 'dialog',
      dialogLayout: 'compact',
      label: 'New shopping list',
      trigger: event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    });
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
