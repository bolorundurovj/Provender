import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { type IconName } from '../icon/icons';

export type StatusKind = 'expired' | 'overdue' | 'dueSoon' | 'belowMin';

interface StatusMeta {
  readonly label: string;
  readonly icon: IconName;
  readonly modifier: string;
}

export const STATUS_META: Readonly<Record<StatusKind, StatusMeta>> = {
  expired: { label: 'Expired', icon: 'warn', modifier: 'expired' },
  overdue: { label: 'Overdue', icon: 'hist', modifier: 'overdue' },
  dueSoon: { label: 'Due soon', icon: 'clock', modifier: 'due-soon' },
  belowMin: { label: 'Below min. stock', icon: 'low', modifier: 'below-min' },
};

@Component({
  selector: 'pv-status-chip',
  imports: [IconComponent],
  template: `<pv-icon [name]="meta().icon" size="small" class="status-chip__icon" />{{ text() }}`,
  styleUrl: './status-chip.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': "'status-chip status-chip--' + meta().modifier" },
})
export class StatusChipComponent {
  readonly status = input.required<StatusKind>();
  readonly detail = input<string | null>(null);
  protected readonly meta = computed(() => STATUS_META[this.status()]);
  protected readonly text = computed(() => {
    const detail = this.detail();
    return detail ? `${this.meta().label} · ${detail}` : this.meta().label;
  });
}
