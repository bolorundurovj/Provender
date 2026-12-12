import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { QuickActions } from '../../core/stock/quick-actions';
import { type AttentionStatus } from '../../core/stock/stock-selectors';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';
import { type OverlayService } from '../../ui/overlay/overlay.service';
import { type DashboardStore } from './dashboard.store';
import { STATUS_TITLES, type StatusRow, statusSubtitle } from './status-list';

export interface StatusPanelData {
  readonly status: AttentionStatus;
  readonly dashboard: DashboardStore;
}

export interface RowAction {
  readonly label: string;
  readonly primary: boolean;
  readonly disabled: boolean;
  readonly run: () => unknown;
}

export function openStatusPanel(
  overlays: OverlayService,
  android: boolean,
  data: StatusPanelData,
  trigger: HTMLElement | null = null,
): OverlayHandle {
  return overlays.open(StatusPanelComponent, {
    kind: android ? 'sheet' : 'drawer',
    label: STATUS_TITLES[data.status],
    data,
    trigger,
  });
}

@Component({
  selector: 'pv-status-panel',
  imports: [ButtonComponent, IconComponent, RouterLink],
  templateUrl: './status-panel.component.html',
  styleUrl: './status-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusPanelComponent {
  protected readonly handle = inject<OverlayHandle>(OVERLAY_HANDLE);
  private readonly data = inject<StatusPanelData>(OVERLAY_DATA);
  private readonly quick = inject(QuickActions);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly dashboard = this.data.dashboard;
  protected readonly status = this.data.status;
  protected readonly title = STATUS_TITLES[this.data.status];
  protected readonly subtitle = computed(() =>
    statusSubtitle(this.data.status, this.dashboard.stock.dueSoonDays()),
  );
  protected readonly rows = computed(() => this.dashboard.rowsFor(this.data.status));
  protected readonly bulk = computed(
    () => this.data.status === 'belowMin' && this.rows().some((row) => !row.onList),
  );

  protected failure(row: StatusRow): string | null {
    const state = this.dashboard.listAdds().get(row.productId);
    return state?.status === 'failed' ? `Not added: ${state.reason}` : null;
  }

  protected actions(row: StatusRow): readonly RowAction[] {
    const item = row.item;
    if (!item) {
      const state = this.dashboard.listAdds().get(row.productId);
      if (row.onList) {
        return [{ label: 'On the list', primary: false, disabled: true, run: () => null }];
      }
      return [
        {
          label: state?.status === 'failed' ? 'Retry' : 'Add to shopping list',
          primary: true,
          disabled: !this.dashboard.online() || state?.status === 'pending',
          run: () => this.dashboard.addToList(row),
        },
      ];
    }
    const unavailable = !this.quick.consumeAvailability(item).enabled;
    const spoiled = {
      label: 'Consume (spoiled)',
      primary: this.data.status === 'expired',
      disabled: unavailable,
      run: () =>
        this.data.status === 'expired'
          ? this.quick.consumeAll(item, { spoiled: true })
          : this.quick.consumeOne(item, { spoiled: true }),
    };
    const one = {
      label: this.quick.consumeLabel(item),
      primary: this.data.status !== 'expired',
      disabled: unavailable,
      run: () => this.quick.consumeOne(item),
    };
    if (this.data.status === 'expired') {
      return [spoiled, one];
    }
    return [
      one,
      {
        label: 'Mark as opened',
        primary: false,
        disabled: !this.quick.openAvailability(item).enabled,
        run: () => this.quick.openOne(item),
      },
      spoiled,
    ];
  }

  protected async addAll(): Promise<void> {
    const result = await this.dashboard.addAllMissing(this.rows());
    if (result.failed === 0 && result.added > 0) {
      this.handle.close();
    }
  }
}
