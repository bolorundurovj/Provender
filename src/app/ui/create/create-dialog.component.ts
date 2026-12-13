import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '../button/button.component';
import { SwitchComponent } from '../forms/switch.component';
import { TextFieldComponent } from '../forms/text-field.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';
import { type CreateAdapter, type CreatedItem } from './create-adapter';

export interface CreateDialogData {
  readonly adapter: CreateAdapter;
  readonly name?: string;
}

@Component({
  selector: 'pv-create-dialog',
  imports: [ButtonComponent, ReactiveFormsModule, SwitchComponent, TextFieldComponent],
  template: `<form class="create" [formGroup]="form" (ngSubmit)="save()">
    <div>
      <h2 class="create__title">{{ adapter.title }}</h2>
      <p class="create__description">{{ adapter.description }}</p>
    </div>
    <pv-text-field
      label="Name"
      formControlName="name"
      [placeholder]="adapter.placeholder"
      (input)="followPlural()"
    />
    @if (adapter.plural) {
      <pv-text-field label="Name in plural form" formControlName="plural" />
    }
    @if (adapter.freezer) {
      <pv-switch label="This is a freezer" formControlName="freezer" />
    }
    @if (error(); as error) {
      <p class="create__error" role="alert">{{ error }}</p>
    }
    <div class="create__actions">
      <button type="button" pvButton="text" (click)="handle.close()">Cancel</button>
      <button type="submit" pvButton [disabled]="form.invalid || saving()">Create</button>
    </div>
  </form>`,
  styleUrl: './create-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateDialogComponent {
  protected readonly handle = inject<OverlayHandle<CreatedItem>>(OVERLAY_HANDLE);
  private readonly data = inject<CreateDialogData>(OVERLAY_DATA);
  protected readonly adapter = this.data.adapter;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = new FormGroup({
    name: new FormControl(this.data.name ?? '', {
      nonNullable: true,
      validators: [(control) => (/\S/.test(String(control.value)) ? null : { required: true })],
    }),
    plural: new FormControl(this.data.name ? `${this.data.name}s` : '', { nonNullable: true }),
    freezer: new FormControl(false, { nonNullable: true }),
  });
  private lastName = this.form.controls.name.value;

  // Like the board: the plural follows the name until the user edits it.
  protected followPlural(): void {
    const { name, plural } = this.form.controls;
    if (plural.value === '' || plural.value === `${this.lastName}s`) {
      plural.setValue(`${name.value}s`);
    }
    this.lastName = name.value;
  }

  protected async save(): Promise<void> {
    if (this.form.invalid || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const { name, plural, freezer } = this.form.getRawValue();
    const result = await this.adapter.create({
      name: name.trim(),
      ...(this.adapter.plural ? { plural: plural.trim() || `${name.trim()}s` } : {}),
      ...(this.adapter.freezer ? { freezer } : {}),
    });
    this.saving.set(false);
    if (result.ok) {
      this.handle.close({ id: result.id, name: result.name });
    } else {
      this.error.set(result.message);
    }
  }
}
