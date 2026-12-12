import { ChangeDetectionStrategy, Component, computed, forwardRef, input } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { fieldId } from './field-ids';
import { FormValue } from './form-value';

@Component({
  selector: 'pv-text-field',
  template: `<label class="field__label" [for]="id">{{ label() }}</label>
    <span class="field__box" [class.field__box--invalid]="error()">
      <input
        class="field__input"
        [id]="id"
        [type]="type()"
        [attr.inputmode]="inputMode()"
        [attr.autocomplete]="autocomplete()"
        [attr.placeholder]="placeholder()"
        [attr.aria-invalid]="error() ? 'true' : null"
        [attr.aria-describedby]="describedBy()"
        [value]="value()"
        [disabled]="disabled()"
        (input)="onInput($event)"
        (blur)="markTouched()"
      />
    </span>
    @if (error(); as message) {
      <span class="field__error" [id]="id + '-error'">{{ message }}</span>
    } @else if (hint(); as text) {
      <span class="field__hint" [id]="id + '-hint'">{{ text }}</span>
    }`,
  styleUrl: './text-field.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => TextFieldComponent), multi: true },
  ],
  host: { class: 'pv-field', '[class.field--disabled]': 'disabled()' },
})
export class TextFieldComponent extends FormValue<string> {
  readonly label = input.required<string>();
  readonly type = input<'text' | 'url' | 'password' | 'search' | 'number' | 'date'>('text');
  readonly inputMode = input<string | null>(null);
  readonly autocomplete = input<string | null>(null);
  readonly placeholder = input<string | null>(null);
  readonly hint = input<string | null>(null);
  readonly error = input<string | null>(null);
  protected readonly id = fieldId('text');
  protected readonly describedBy = computed(() => {
    if (this.error()) return `${this.id}-error`;
    return this.hint() ? `${this.id}-hint` : null;
  });

  protected initialValue(): string {
    return '';
  }

  protected onInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.update(event.target.value);
    }
  }
}
