import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { type StockItem } from '../../api/grocy/stock.models';
import { formatAmount } from '../../core/stock/format';
import { QuickActions } from '../../core/stock/quick-actions';
import { type StatusFilter, type StockRow } from '../../core/stock/stock-selectors';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { type IconName } from '../../ui/icon/icons';
import { StatusChipComponent, type StatusKind } from '../../ui/status-chip/status-chip.component';
import { DashboardStore } from './dashboard.store';

const CARD_ICONS: Readonly<Record<StatusKind, IconName>> = {
  expired: 'warn',
  overdue: 'hist',
  dueSoon: 'clock',
  belowMin: 'low',
};

@Component({
  selector: 'pv-dashboard-page',
  imports: [ButtonComponent, IconComponent, RouterLink, StatusChipComponent],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DashboardStore],
})
export class DashboardPage {
  protected readonly dashboard = inject(DashboardStore);
  protected readonly actions = inject(QuickActions);
  protected readonly icons = CARD_ICONS;
  private readonly router = inject(Router);

  constructor() {
    void this.dashboard.load();
  }

  protected async openStock(status: StatusFilter | null): Promise<void> {
    this.dashboard.stock.filters.set({ text: '', status, locationId: null });
    await this.router.navigateByUrl('/stock');
  }

  protected amount(item: StockItem): string {
    return formatAmount(
      item.amount,
      this.dashboard.stock.units().get(item.product.quantityUnitStockId),
    );
  }

  protected location(item: StockItem): string {
    return this.dashboard.stock.locations().get(item.product.locationId) ?? '';
  }

  protected chip(row: StockRow): StatusKind {
    return row.status === 'ok' ? 'dueSoon' : row.status;
  }
}
