import { ProductPictureComponent } from '../../ui/product-picture/product-picture.component';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { TodayComponent } from './today.component';
import { ChoresDueComponent } from './chores-due.component';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { type StockItem } from '../../api/grocy/stock.models';
import { formatAmount } from '../../core/stock/format';
import { QuickActions } from '../../core/stock/quick-actions';
import { type AttentionStatus, type StockRow } from '../../core/stock/stock-selectors';
import { PageActions } from '../../core/navigation/page-actions.service';
import { UI_PLATFORM } from '../../platform/platform';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { type IconName } from '../../ui/icon/icons';
import { StatusChipComponent, type StatusKind } from '../../ui/status-chip/status-chip.component';
import { AndroidDashboardComponent } from './android-dashboard.component';
import { DashboardStore } from './dashboard.store';
import { openStatusPanel } from './status-panel.component';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { Connectivity } from '../../core/connectivity/connectivity.service';

const CARD_ICONS: Readonly<Record<StatusKind, IconName>> = {
  expired: 'warn',
  overdue: 'hist',
  dueSoon: 'clock',
  belowMin: 'low',
};

@Component({
  selector: 'pv-dashboard-page',
  imports: [
    ProductPictureComponent,
    TodayComponent,
    ChoresDueComponent,
    AndroidDashboardComponent,
    ButtonComponent,
    IconComponent,
    RouterLink,
    StatusChipComponent,
  ],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DashboardStore, MealPlanStore],
})
export class DashboardPage {
  protected readonly online = inject(Connectivity).online;
  protected readonly dashboard = inject(DashboardStore);
  protected readonly actions = inject(QuickActions);
  protected readonly icons = CARD_ICONS;
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly productForms = inject(ProductFormDialogs);
  private readonly headActions = viewChild.required<TemplateRef<unknown>>('headActions');
  private readonly overlays = inject(OverlayService);

  constructor() {
    void this.dashboard.load();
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

  protected openStatus(status: AttentionStatus, event: Event): void {
    openStatusPanel(
      this.overlays,
      this.android,
      { status, dashboard: this.dashboard },
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    );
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
