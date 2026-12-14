import { ProductPictureComponent } from '../../ui/product-picture/product-picture.component';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { type StockItem } from '../../api/grocy/stock.models';
import { CLOCK } from '../../core/clock/clock';
import { formatAmount, formatDueDate, formatMoney } from '../../core/stock/format';
import { QuickActions } from '../../core/stock/quick-actions';
import { type AttentionStatus, type StockRow } from '../../core/stock/stock-selectors';
import { StockStore } from '../../core/stock/stock.store';
import { ProductActions } from '../../core/stock/product-actions';
import { ProductActionsSheet } from '../../ui/product-actions/product-actions-sheet';
import { PageActions } from '../../core/navigation/page-actions.service';
import { UI_PLATFORM } from '../../platform/platform';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { ChipComponent } from '../../ui/chip/chip.component';
import { FailedBookingComponent } from '../../ui/failed-booking/failed-booking.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { StatusChipComponent, type StatusKind } from '../../ui/status-chip/status-chip.component';
import { AndroidStockComponent } from './android-stock.component';
import { DEFAULT_SORT, type SortColumn, nextSort, sortRows, statusChips } from './stock-sort';

@Component({
  selector: 'pv-stock-overview-page',
  imports: [
    ProductPictureComponent,
    FailedBookingComponent,
    AndroidStockComponent,
    ButtonComponent,
    ChipComponent,
    IconComponent,
    RouterLink,
    StatusChipComponent,
  ],
  templateUrl: './stock-overview.page.html',
  styleUrl: './stock-overview.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StockOverviewPage {
  protected readonly store = inject(StockStore);
  protected readonly actions = inject(QuickActions);
  private readonly productActions = inject(ProductActions);
  private readonly sheet = inject(ProductActionsSheet);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly productForms = inject(ProductFormDialogs);
  private readonly headActions = viewChild.required<TemplateRef<unknown>>('headActions');
  private readonly now = inject(CLOCK);
  protected readonly sort = signal(DEFAULT_SORT);
  protected readonly grouped = signal(false);

  protected readonly chips = computed(() =>
    statusChips(this.store.rows(), this.store.filters(), this.store.filterCounts()),
  );

  protected readonly groups = computed(() => {
    const sort = this.sort();
    if (!this.grouped()) {
      return [{ name: null, rows: sortRows(this.store.filteredRows(), sort) }];
    }
    return this.store.groupedRows().map((group) => ({
      name: group.name,
      rows: sortRows(group.rows, sort),
    }));
  });

  protected readonly summary = computed(() => {
    const rows = this.store.filteredRows();
    const value = rows.reduce((total, row) => total + row.item.value, 0);
    return `${String(rows.length)} products · stock value ${formatMoney(value, this.store.currency())}`;
  });

  protected readonly locationOptions = computed(() =>
    [...this.store.locations()].sort((a, b) => a[1].localeCompare(b[1])),
  );

  constructor() {
    void this.store.refresh();
    const pageActions = inject(PageActions);
    const destroyRef = inject(DestroyRef);
    effect(() => {
      if (!this.android) {
        pageActions.show(this.headActions(), destroyRef);
      }
    });
  }
  protected newProduct(event: Event): void {
    void this.productForms.create(
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    );
  }

  protected setText(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      const text = event.target.value;
      this.store.filters.update((filters) => ({ ...filters, text }));
    }
  }

  protected setLocation(event: Event): void {
    if (event.target instanceof HTMLSelectElement) {
      const value = event.target.value;
      this.store.filters.update((filters) => ({
        text: filters.text,
        status: filters.status,
        locationId: value === '' ? null : Number(value),
      }));
    }
  }

  protected setStatus(status: AttentionStatus | null): void {
    this.store.filters.update((filters) => ({ ...filters, status }));
  }

  protected sortBy(column: SortColumn): void {
    this.sort.update((current) => nextSort(current, column));
  }

  protected ariaSort(column: SortColumn): 'ascending' | 'descending' | 'none' {
    const sort = this.sort();
    return sort.column === column ? sort.direction : 'none';
  }

  protected openActions(item: StockItem, event: Event): void {
    this.sheet.open(
      this.productActions.model(item),
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    );
  }

  protected amount(item: StockItem): string {
    return formatAmount(item.amount, this.store.units().get(item.product.quantityUnitStockId));
  }

  protected quickLabel(item: StockItem, verb: 'consume' | 'open'): string {
    const unit = this.store.units().get(item.product.quantityUnitStockId);
    const amount =
      verb === 'consume' ? item.product.quickConsumeAmount : item.product.quickOpenAmount;
    const text = formatAmount(amount, unit);
    return verb === 'consume'
      ? `Consume ${text} of ${item.product.name}`
      : `Mark ${text} of ${item.product.name} as opened`;
  }

  protected location(item: StockItem): string {
    return this.store.locations().get(item.product.locationId) ?? '';
  }

  protected groupName(item: StockItem): string {
    const id = item.product.productGroupId;
    return id === null ? '' : (this.store.productGroups().get(id) ?? '');
  }

  protected due(item: StockItem): string {
    return formatDueDate(item.nextDueDate, this.now());
  }

  protected money(item: StockItem): string {
    return formatMoney(item.value, this.store.currency());
  }

  protected chipStatus(row: StockRow): StatusKind | null {
    return row.status === 'ok' ? null : row.status;
  }
}
