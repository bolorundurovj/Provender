import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { type ConsumeDraft, type ConsumeValues } from '../../core/transactions/transaction-drafts';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../button/button.component';
import { ChipComponent } from '../chip/chip.component';
import { StepperComponent } from '../forms/stepper.component';
import { SwitchComponent } from '../forms/switch.component';
import { IconComponent } from '../icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';

export interface ConsumeDialogData {
  readonly draft: ConsumeDraft;
}

// Android board TRANSACTION DIALOG and web TRANSACTION DRAWER for Consume and Mark as opened,
// including the insufficient stock state (States S3).
@Component({
  selector: 'pv-consume-dialog',
  imports: [
    ButtonComponent,
    ChipComponent,
    IconComponent,
    ReactiveFormsModule,
    StepperComponent,
    SwitchComponent,
  ],
  templateUrl: './consume-dialog.component.html',
  styleUrl: './transaction-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsumeDialogComponent {
  protected readonly handle = inject<OverlayHandle<boolean | 'inventory'>>(OVERLAY_HANDLE);
  protected readonly draft = inject<ConsumeDialogData>(OVERLAY_DATA).draft;
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly shortage = signal<{ entered: number; available: number } | null>(null);

  protected readonly form = new FormGroup({
    amount: new FormControl(this.draft.defaults.amount, { nonNullable: true }),
    locationId: new FormControl<number | null>(this.draft.defaults.locationId),
    spoiled: new FormControl(this.draft.defaults.spoiled, { nonNullable: true }),
  });

  protected readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  private readonly current = computed<ConsumeValues>(() => ({
    amount: this.values().amount ?? this.draft.defaults.amount,
    locationId: this.values().locationId ?? null,
    spoiled: this.values().spoiled ?? false,
  }));

  protected readonly check = computed(() => this.draft.check(this.current()));
  protected readonly saveLabel = computed(() => this.draft.saveLabel(this.current().amount));
  protected readonly problem = computed(() => {
    const shortage = this.shortage();
    return shortage ? this.draft.insufficient(shortage.entered, shortage.available) : null;
  });

  protected async save(amount = this.current().amount): Promise<void> {
    if (this.saving() || (this.check().error !== null && amount === this.current().amount)) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const result = await this.draft.submit({ ...this.current(), amount });
    this.saving.set(false);
    if (result.ok) {
      this.handle.close(true);
      return;
    }
    if (this.draft.kind === 'consume' && result.available !== undefined) {
      this.shortage.set({ entered: amount, available: result.available });
    } else {
      this.error.set(result.message);
    }
  }

  protected consumeAvailable(): void {
    const shortage = this.shortage();
    if (shortage) {
      this.shortage.set(null);
      this.form.controls.amount.setValue(shortage.available);
      void this.save(shortage.available);
    }
  }
}
