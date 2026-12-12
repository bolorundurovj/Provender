import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { type IconName } from '../icon/icons';

@Component({
  selector: 'pv-empty-state',
  imports: [IconComponent],
  template: `@if (icon(); as name) {
      <pv-icon [name]="name" size="large" class="empty-state__icon" />
    }
    <p class="empty-state__message">{{ message() }}</p>
    <div class="empty-state__actions"><ng-content /></div>`,
  styleUrl: './empty-state.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pv-empty-state', role: 'status' },
})
export class EmptyStateComponent {
  readonly message = input.required<string>();
  readonly icon = input<IconName | null>(null);
}
