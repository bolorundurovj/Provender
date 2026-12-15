import { ChangeDetectionStrategy, Component, forwardRef, inject, input } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { UI_PLATFORM } from '../../platform/platform';
import { FormValue } from './form-value';

@Component({
  selector: 'pv-switch',
  imports: [MatSlideToggle],
  template: `@if (android) {
      <mat-slide-toggle
        class="switch switch--material"
        labelPosition="before"
        [fullWidth]="!!supporting()"
        [checked]="value()"
        [disabled]="disabled()"
        (change)="set($event.checked)"
      >
        <span class="switch__text">
          <span class="switch__label">{{ label() }}</span>
          @if (supporting(); as text) {
            <span class="switch__supporting">{{ text }}</span>
          }
        </span>
      </mat-slide-toggle>
    } @else {
      <button
        type="button"
        role="switch"
        class="switch"
        [attr.aria-checked]="value()"
        [disabled]="disabled()"
        (click)="set(!value())"
      >
        <span class="switch__text">
          <span class="switch__label">{{ label() }}</span>
          @if (supporting(); as text) {
            <span class="switch__supporting">{{ text }}</span>
          }
        </span>
        <span class="switch__track" aria-hidden="true"><span class="switch__thumb"></span></span>
      </button>
    }`,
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
  protected readonly android = inject(UI_PLATFORM) === 'android';

  protected initialValue(): boolean {
    return false;
  }

  protected set(checked: boolean): void {
    this.update(checked);
    this.markTouched();
  }
}
