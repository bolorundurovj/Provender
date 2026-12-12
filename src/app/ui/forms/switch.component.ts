import { ChangeDetectionStrategy, Component, forwardRef, input } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { FormValue } from './form-value';

@Component({
  selector: 'pv-switch',
  template: `<button
    type="button"
    role="switch"
    class="switch"
    [attr.aria-checked]="value()"
    [disabled]="disabled()"
    (click)="toggle()"
  >
    <span class="switch__text">
      <span class="switch__label">{{ label() }}</span>
      @if (supporting(); as text) {
        <span class="switch__supporting">{{ text }}</span>
      }
    </span>
    <span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>
  </button>`,
  styleUrl: './switch.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SwitchComponent), multi: true },
  ],
  host: { class: 'pv-switch' },
})
export class SwitchComponent extends FormValue<boolean> {
  readonly label = input.required<string>();
  readonly supporting = input<string | null>(null);

  protected initialValue(): boolean {
    return false;
  }

  protected toggle(): void {
    this.update(!this.value());
    this.markTouched();
  }
}
