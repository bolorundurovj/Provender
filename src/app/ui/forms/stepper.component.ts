import { ChangeDetectionStrategy, Component, computed, forwardRef, input } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { IconComponent } from '../icon/icon.component';
import { FormValue } from './form-value';

@Component({
  selector: 'pv-stepper',
  imports: [IconComponent],
  template: `@if (separateUnit()) {
      <span class="field__label">{{ label() }}</span>
    }
    <div class="stepper-row">
      <span class="field__box stepper" role="group" [attr.aria-label]="label()">
        <button
          type="button"
          class="stepper__button"
          [attr.aria-label]="'Decrease ' + label()"
          [disabled]="disabled() || value() <= min()"
          (click)="change(-step())"
        >
          <pv-icon name="minus" />
        </button>
        <output class="stepper__value" aria-live="polite">{{ display() }}</output>
        <button
          type="button"
          class="stepper__button"
          [attr.aria-label]="'Increase ' + label()"
          [disabled]="disabled() || value() >= max()"
          (click)="change(step())"
        >
          <pv-icon name="plus" />
        </button>
      </span>
      @if (separateUnit() && unit()) {
        <span class="field__box stepper-unit">{{ unit() }}</span>
      }
    </div>`,
  styleUrl: './stepper.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => StepperComponent), multi: true },
  ],
  host: { class: 'pv-stepper', '[class.field--disabled]': 'disabled()' },
})
export class StepperComponent extends FormValue<number> {
  readonly label = input.required<string>();
  readonly unit = input<string | null>(null);
  readonly separateUnit = input(false);
  readonly min = input(0);
  readonly max = input(Number.MAX_SAFE_INTEGER);
  readonly step = input(1);
  protected readonly display = computed(() => {
    const unit = this.unit();
    return unit && !this.separateUnit() ? `${String(this.value())} ${unit}` : String(this.value());
  });

  protected initialValue(): number {
    return 0;
  }

  protected change(delta: number): void {
    const next = Math.min(this.max(), Math.max(this.min(), this.value() + delta));
    this.update(Math.round(next * 1e6) / 1e6);
    this.markTouched();
  }
}
