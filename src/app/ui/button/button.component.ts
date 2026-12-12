import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text';

@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- an attribute selector keeps native button and link semantics
  selector: 'button[pvButton], a[pvButton]',
  template: '<ng-content />',
  styleUrl: './button.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': "'pv-button pv-button--' + pvButton()" },
})
export class ButtonComponent {
  readonly pvButton = input<ButtonVariant, ButtonVariant | ''>('filled', {
    transform: (value) => value || 'filled',
  });
}
