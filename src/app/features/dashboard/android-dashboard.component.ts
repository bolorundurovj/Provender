import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { type JournalKind } from '../../core/stock/journal';
import { type AttentionStatus } from '../../core/stock/stock-selectors';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { IconComponent } from '../../ui/icon/icon.component';
import { type IconName } from '../../ui/icon/icons';
import { type StatusKind } from '../../ui/status-chip/status-chip.component';
import { DashboardStore } from './dashboard.store';
import { openStatusPanel } from './status-panel.component';

const CARD_ICONS: Readonly<Record<StatusKind, IconName>> = {
  expired: 'warn',
  overdue: 'hist',
  dueSoon: 'clock',
  belowMin: 'low',
};

const JOURNAL_ICONS: Readonly<Record<JournalKind, IconName>> = {
  purchase: 'plus',
  consume: 'minus',
  spoiled: 'trash',
  opened: 'open',
  transfer: 'transfer',
  inventory: 'inventory',
};

@Component({
  selector: 'pv-android-dashboard',
  imports: [IconComponent, RouterLink],
  templateUrl: './android-dashboard.component.html',
  styleUrl: './android-dashboard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AndroidDashboardComponent {
  protected readonly dashboard = inject(DashboardStore);
  protected readonly cardIcons = CARD_ICONS;
  protected readonly journalIcons = JOURNAL_ICONS;
  protected readonly android = true;
  private readonly overlays = inject(OverlayService);

  protected openStatus(status: AttentionStatus, event: Event): void {
    openStatusPanel(
      this.overlays,
      this.android,
      { status, dashboard: this.dashboard },
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    );
  }
}
