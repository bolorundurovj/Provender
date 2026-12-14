import { TodayComponent } from './today.component';
import { ChoresDueComponent } from './chores-due.component';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { type AttentionStatus } from '../../core/stock/stock-selectors';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { IconComponent } from '../../ui/icon/icon.component';
import { JOURNAL_ICONS } from '../../ui/journal/journal-icons';
import { type IconName } from '../../ui/icon/icons';
import { type StatusKind } from '../../ui/status-chip/status-chip.component';
import { DashboardStore } from './dashboard.store';
import { openStatusPanel } from './status-panel.component';
import { Connectivity } from '../../core/connectivity/connectivity.service';

const CARD_ICONS: Readonly<Record<StatusKind, IconName>> = {
  expired: 'warn',
  overdue: 'hist',
  dueSoon: 'clock',
  belowMin: 'low',
};

@Component({
  selector: 'pv-android-dashboard',
  imports: [TodayComponent, ChoresDueComponent, IconComponent, RouterLink],
  templateUrl: './android-dashboard.component.html',
  styleUrl: './android-dashboard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AndroidDashboardComponent {
  protected readonly online = inject(Connectivity).online;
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
