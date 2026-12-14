import { ChangeDetectionStrategy, Component, forwardRef, input } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { IconComponent } from '../icon/icon.component';
import { FormValue } from './form-value';

export interface SegmentOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown']);
const PREVIOUS_KEYS = new Set(['ArrowLeft', 'ArrowUp']);

@Component({
  selector: 'pv-segmented',
  imports: [IconComponent],
  template: `@for (option of options(); track option.value; let index = $index) {
    <button
      type="button"
      role="radio"
      class="segment"
      [attr.aria-checked]="option.value === value()"
      [tabindex]="option.value === value() || (value() === null && index === 0) ? 0 : -1"
      [disabled]="disabled()"
      (click)="select(option.value)"
      (keydown)="onKeydown($event, index)"
    >
      @if (variant() === 'default' && option.value === value()) {
        <pv-icon name="check" size="small" />
      }
      {{ option.label }}
    </button>
  }`,
  styleUrl: './segmented.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SegmentedComponent), multi: true },
  ],
  host: {
    class: 'pv-segmented',
    role: 'radiogroup',
    '[attr.aria-label]': 'label()',
    '[class.pv-segmented--field]': "variant() === 'web-field'",
    '[class.pv-segmented--web-theme]': "variant() !== 'default'",
  },
})
export class SegmentedComponent<T extends string> extends FormValue<T | null> {
  readonly label = input.required<string>();
  readonly options = input.required<readonly SegmentOption<T>[]>();
  readonly variant = input<'default' | 'web-theme' | 'web-field'>('default');

  protected initialValue(): T | null {
    return null;
  }

  protected select(value: T): void {
    this.update(value);
    this.markTouched();
  }

  protected onKeydown(event: KeyboardEvent, index: number): void {
    const step = NEXT_KEYS.has(event.key) ? 1 : PREVIOUS_KEYS.has(event.key) ? -1 : 0;
    if (step === 0) {
      return;
    }
    event.preventDefault();
    const options = this.options();
    const next = options[(index + step + options.length) % options.length];
    if (next) {
      this.select(next.value);
      const target = event.currentTarget;
      const buttons = target instanceof HTMLElement ? target.parentElement?.children : undefined;
      const button = buttons?.item(options.indexOf(next));
      if (button instanceof HTMLElement) {
        button.focus();
      }
    }
  }
}
