import { ProductPictureComponent } from '../../ui/product-picture/product-picture.component';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type TemplateRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { type StockItem } from '../../api/grocy/stock.models';
import { CLOCK, localIsoDate } from '../../core/clock/clock';
import { PageActions } from '../../core/navigation/page-actions.service';
import { formatAmount, formatMoney } from '../../core/stock/format';
import { QuickActions } from '../../core/stock/quick-actions';
import {
  type AttentionStatus,
  type StockRow,
  statusDetail,
} from '../../core/stock/stock-selectors';
import { StockStore } from '../../core/stock/stock.store';
import { ProductActions } from '../../core/stock/product-actions';
import { ProductActionsSheet } from '../../ui/product-actions/product-actions-sheet';
import { ChipComponent } from '../../ui/chip/chip.component';
import { FailedBookingComponent } from '../../ui/failed-booking/failed-booking.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { StatusChipComponent, type StatusKind } from '../../ui/status-chip/status-chip.component';
import { sortByStatus, statusChips } from './stock-sort';

@Component({
  selector: 'pv-android-stock',
  imports: [
    ProductPictureComponent,
    FailedBookingComponent,
    ChipComponent,
    IconComponent,
    RouterLink,
    StatusChipComponent,
  ],
  templateUrl: './android-stock.component.html',
  styleUrl: './android-stock.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AndroidStockComponent {
  protected readonly store = inject(StockStore);
  protected readonly actions = inject(QuickActions);
  private readonly productActions = inject(ProductActions);
  private readonly sheet = inject(ProductActionsSheet);
  private readonly now = inject(CLOCK);
  protected readonly grouped = signal(false);
  private readonly barActions = viewChild.required<TemplateRef<unknown>>('barActions');

  protected readonly chips = computed(() =>
    statusChips(this.store.rows(), this.store.filters(), this.store.filterCounts()),
  );

  protected readonly locations = computed(() =>
    [...this.store.locations()].sort((a, b) => a[1].localeCompare(b[1])),
  );

  protected readonly groups = computed(() =>
    this.grouped()
      ? this.store
          .groupedRows()
          .map((group) => ({ name: group.name, rows: sortByStatus(group.rows) }))
      : [{ name: null, rows: sortByStatus(this.store.filteredRows()) }],
  );

  protected readonly summary = computed(() => {
    const rows = this.store.filteredRows();
    const value = rows.reduce((total, row) => total + row.item.value, 0);
    return `${String(rows.length)} products · stock value ${formatMoney(value, this.store.currency())}`;
  });

  constructor() {
    const pageActions = inject(PageActions);
    const destroyRef = inject(DestroyRef);
    effect(() => {
      pageActions.show(this.barActions(), destroyRef);
    });
  }

  protected setText(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      const text = event.target.value;
      this.store.filters.update((filters) => ({ ...filters, text }));
    }
  }

  protected setStatus(status: AttentionStatus | null): void {
    this.store.filters.update((filters) => ({ ...filters, status }));
  }

  protected setLocation(locationId: number | null): void {
    this.store.filters.update((filters) => ({
      text: filters.text,
      status: filters.status,
      locationId,
    }));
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

  protected location(item: StockItem): string {
    return this.store.locations().get(item.product.locationId) ?? '';
  }

  protected quickLabel(item: StockItem): string {
    const unit = this.store.units().get(item.product.quantityUnitStockId);
    return `Consume ${formatAmount(item.product.quickConsumeAmount, unit)} of ${item.product.name}`;
  }

  protected chipStatus(row: StockRow): StatusKind | null {
    return row.status === 'ok' ? null : row.status;
  }

  protected chipDetail(row: StockRow): string | null {
    return statusDetail(row, localIsoDate(this.now()));
  }
}
