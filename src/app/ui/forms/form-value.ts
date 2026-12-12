import { signal } from '@angular/core';
import { type ControlValueAccessor } from '@angular/forms';

export abstract class FormValue<T> implements ControlValueAccessor {
  protected readonly value = signal<T>(this.initialValue());
  protected readonly disabled = signal(false);
  private changed: (value: T) => void = () => undefined;
  private touched: () => void = () => undefined;

  protected abstract initialValue(): T;

  writeValue(value: T | null | undefined): void {
    this.value.set(value ?? this.initialValue());
  }

  registerOnChange(fn: (value: T) => void): void {
    this.changed = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.touched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  protected update(value: T): void {
    this.value.set(value);
    this.changed(value);
  }

  protected markTouched(): void {
    this.touched();
  }
}
