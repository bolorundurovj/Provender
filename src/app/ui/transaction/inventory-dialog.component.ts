import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { CreateAdapters } from '../../core/master-data/create-adapters';
import { type Choice, type InventoryDraft } from '../../core/transactions/transaction-drafts';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../button/button.component';
import { ChipComponent } from '../chip/chip.component';
import { CreateInPlace } from '../create/create-in-place.service';
import { StepperComponent } from '../forms/stepper.component';
import { TextFieldComponent } from '../forms/text-field.component';
import { IconComponent } from '../icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';

export interface InventoryDialogData {
  readonly draft: InventoryDraft;
}

// Android board a-inventory and the web TRANSACTION DRAWER for Inventory.
@Component({
  selector: 'pv-inventory-dialog',
  imports: [
    ButtonComponent,
    ChipComponent,
    IconComponent,
    ReactiveFormsModule,
    StepperComponent,
    TextFieldComponent,
  ],
  templateUrl: './inventory-dialog.component.html',
  styleUrl: './transaction-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryDialogComponent {
  protected readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);
  protected readonly draft = inject<InventoryDialogData>(OVERLAY_DATA).draft;
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly adapters = inject(CreateAdapters);
  private readonly createInPlace = inject(CreateInPlace);
  protected readonly locations = signal<readonly Choice[]>(this.draft.locations);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = new FormGroup({
    amount: new FormControl(this.draft.defaults.amount, { nonNullable: true }),
    dueDate: new FormControl(this.draft.defaults.dueDate, { nonNullable: true }),
    locationId: new FormControl(this.draft.defaults.locationId, { nonNullable: true }),
  });

  protected readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  protected readonly amount = computed(() => this.values().amount ?? this.draft.defaults.amount);
  protected readonly adds = computed(() => this.draft.difference(this.amount()) > 0);

  protected async newLocation(event: Event): Promise<void> {
    const created = await this.createInPlace.create(
      this.adapters.for('location'),
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    );
    if (created) {
      this.locations.update((list) => [...list, { id: created.id, label: created.name }]);
      this.form.controls.locationId.setValue(created.id);
    }
  }

  protected async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    const result = await this.draft.submit(this.form.getRawValue());
    this.saving.set(false);
    if (result.ok) {
      this.handle.close(true);
    } else {
      this.error.set(result.message);
    }
  }
}
