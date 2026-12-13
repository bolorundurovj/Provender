import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { CreateAdapters } from '../../core/master-data/create-adapters';
import {
  type Choice,
  type TransferDraft,
  type TransferValues,
} from '../../core/transactions/transaction-drafts';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../button/button.component';
import { ChipComponent } from '../chip/chip.component';
import { CreateInPlace } from '../create/create-in-place.service';
import { StepperComponent } from '../forms/stepper.component';
import { IconComponent } from '../icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';

export interface TransferDialogData {
  readonly draft: TransferDraft;
}

// Android board a-transfer and the web TRANSACTION DRAWER for Transfer.
@Component({
  selector: 'pv-transfer-dialog',
  imports: [ButtonComponent, ChipComponent, IconComponent, ReactiveFormsModule, StepperComponent],
  templateUrl: './transfer-dialog.component.html',
  styleUrl: './transaction-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TransferDialogComponent {
  protected readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);
  protected readonly draft = inject<TransferDialogData>(OVERLAY_DATA).draft;
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly adapters = inject(CreateAdapters);
  private readonly createInPlace = inject(CreateInPlace);
  private readonly created = signal<readonly Choice[]>([]);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = new FormGroup({
    amount: new FormControl(this.draft.defaults.amount, { nonNullable: true }),
    fromId: new FormControl<number | null>(this.draft.defaults.fromId),
    toId: new FormControl<number | null>(this.draft.defaults.toId),
  });

  protected readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  private readonly current = computed<TransferValues>(() => ({
    amount: this.values().amount ?? this.draft.defaults.amount,
    fromId: this.values().fromId ?? null,
    toId: this.values().toId ?? null,
  }));

  protected readonly check = computed(() => this.draft.check(this.current()));
  protected readonly destinations = computed(() => [
    ...this.draft.destinations(this.current().fromId),
    ...this.created(),
  ]);

  protected async newLocation(event: Event): Promise<void> {
    const created = await this.createInPlace.create(
      this.adapters.for('location'),
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    );
    if (created) {
      this.created.update((list) => [...list, { id: created.id, label: created.name }]);
      this.form.controls.toId.setValue(created.id);
    }
  }

  protected async save(): Promise<void> {
    if (this.saving() || !this.check().ready) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const result = await this.draft.submit(this.current());
    this.saving.set(false);
    if (result.ok) {
      this.handle.close(true);
    } else {
      this.error.set(result.message);
    }
  }
}
