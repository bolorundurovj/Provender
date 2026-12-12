import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ICONS, type IconName } from './icons';

@Component({
  selector: 'pv-icon',
  template: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path [attr.d]="path()" />
  </svg>`,
  styleUrl: './icon.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': "'pv-icon pv-icon--' + size()" },
})
export class IconComponent {
  readonly name = input.required<IconName>();
  readonly size = input<'small' | 'medium' | 'large'>('medium');
  protected readonly path = computed(() => ICONS[this.name()]);
}
