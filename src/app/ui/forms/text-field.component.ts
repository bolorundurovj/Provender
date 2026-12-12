import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  inject,
  input,
} from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { UI_PLATFORM } from '../../platform/platform';
import { fieldId } from './field-ids';
import { FormValue } from './form-value';

@Component({
  selector: 'pv-text-field',
  imports: [MatFormField, MatHint, MatInput, MatLabel],
  template: `@if (android) {
      <mat-form-field appearance="outline" class="field--material" subscriptSizing="dynamic">
        <mat-label>{{ label() }}</mat-label>
        <input
          matInput
          [id]="id"
          [type]="type()"
          [attr.inputmode]="inputMode()"
          [attr.autocomplete]="autocomplete()"
          [attr.placeholder]="placeholder()"
          [attr.aria-invalid]="error() ? 'true' : null"
          [value]="value()"
          [disabled]="disabled()"
          (input)="onInput($event)"
          (blur)="markTouched()"
        />
        @if (error(); as message) {
          <mat-hint class="field__error" [id]="id + '-error'">{{ message }}</mat-hint>
        } @else if (hint(); as text) {
          <mat-hint [id]="id + '-hint'">{{ text }}</mat-hint>
        }
      </mat-form-field>
    } @else {
      <label class="field__label" [for]="id">{{ label() }}</label>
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
      }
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
  protected readonly android = inject(UI_PLATFORM) === 'android';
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
