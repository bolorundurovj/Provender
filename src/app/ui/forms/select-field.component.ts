import { ChangeDetectionStrategy, Component, forwardRef, input } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { fieldId } from './field-ids';
import { FormValue } from './form-value';

export interface SelectOption<T extends string | number> {
  readonly value: T;
  readonly label: string;
}

@Component({
  selector: 'pv-select-field',
  template: `<label class="field__label" [for]="id">{{ label() }}</label>
    <span class="field__box">
      <select
        class="field__select"
        [id]="id"
        [disabled]="disabled()"
        (change)="onChange($event)"
        (blur)="markTouched()"
      >
        @if (placeholder(); as text) {
          <option value="" [selected]="value() === null" disabled>{{ text }}</option>
        }
        @for (option of options(); track option.value; let index = $index) {
          <option [value]="index" [selected]="option.value === value()">{{ option.label }}</option>
        }
      </select>
    </span>`,
  styleUrl: './select-field.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SelectFieldComponent),
      multi: true,
    },
  ],
  host: { class: 'pv-field', '[class.field--disabled]': 'disabled()' },
})
export class SelectFieldComponent<T extends string | number> extends FormValue<T | null> {
  readonly label = input.required<string>();
  readonly options = input.required<readonly SelectOption<T>[]>();
  readonly placeholder = input<string | null>(null);
  protected readonly id = fieldId('select');

  protected initialValue(): T | null {
    return null;
  }

  protected onChange(event: Event): void {
    if (event.target instanceof HTMLSelectElement && event.target.value !== '') {
      const option = this.options()[Number(event.target.value)];
      if (option) {
        this.update(option.value);
      }
    }
  }
}
