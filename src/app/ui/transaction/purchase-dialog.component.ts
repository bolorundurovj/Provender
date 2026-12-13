import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { CreateAdapters } from '../../core/master-data/create-adapters';
import {
  type Choice,
  type PurchaseDraft,
  type PurchaseValues,
} from '../../core/transactions/transaction-drafts';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../button/button.component';
import { ChipComponent } from '../chip/chip.component';
import { CreateInPlace } from '../create/create-in-place.service';
import { StepperComponent } from '../forms/stepper.component';
import { TextFieldComponent } from '../forms/text-field.component';
import { IconComponent } from '../icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';

function trigger(event: Event): HTMLElement | null {
  return event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
}

// Android board TRANSACTION DIALOG (full screen) and web board TRANSACTION DRAWER, purchase.
@Component({
  selector: 'pv-purchase-dialog',
  imports: [
    ButtonComponent,
    ChipComponent,
    IconComponent,
    ReactiveFormsModule,
    StepperComponent,
    TextFieldComponent,
  ],
  templateUrl: './purchase-dialog.component.html',
  styleUrl: './transaction-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PurchaseDialogComponent {
  protected readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);
  protected readonly draft = inject<PurchaseDraft>(OVERLAY_DATA);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly adapters = inject(CreateAdapters);
  private readonly createInPlace = inject(CreateInPlace);
  protected readonly stores = signal<readonly Choice[]>(this.draft.stores);
  protected readonly locations = signal<readonly Choice[]>(this.draft.locations);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = new FormGroup({
    amount: new FormControl(this.draft.defaults.amount, { nonNullable: true }),
    dueDate: new FormControl(this.draft.defaults.dueDate, { nonNullable: true }),
    price: new FormControl(
      this.draft.defaults.price === null ? '' : this.draft.defaults.price.toFixed(2),
      { nonNullable: true },
    ),
    storeId: new FormControl<number | null>(this.draft.defaults.storeId),
    locationId: new FormControl(this.draft.defaults.locationId, { nonNullable: true }),
  });

  protected readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  protected readonly saveLabel = computed(() =>
    this.draft.saveLabel(this.values().amount ?? this.draft.defaults.amount),
  );

  protected readonly total = computed(() => {
    const price = Number.parseFloat(this.values().price ?? '');
    const amount = this.values().amount ?? 0;
    return Number.isFinite(price) ? (price * amount).toFixed(2) : '';
  });

  protected async newStore(event: Event): Promise<void> {
    const created = await this.createInPlace.create(this.adapters.for('store'), trigger(event));
    if (created) {
      this.stores.update((list) => [...list, { id: created.id, label: created.name }]);
      this.form.controls.storeId.setValue(created.id);
    }
  }

  protected async newLocation(event: Event): Promise<void> {
    const created = await this.createInPlace.create(this.adapters.for('location'), trigger(event));
    if (created) {
      this.locations.update((list) => [...list, { id: created.id, label: created.name }]);
      this.form.controls.locationId.setValue(created.id);
    }
  }

  protected async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    const raw = this.form.getRawValue();
    const price = Number.parseFloat(raw.price);
    const values: PurchaseValues = {
      amount: raw.amount,
      dueDate: raw.dueDate,
      price: Number.isFinite(price) ? price : null,
      storeId: raw.storeId,
      locationId: raw.locationId,
    };
    this.saving.set(true);
    this.error.set(null);
    const result = await this.draft.submit(values);
    this.saving.set(false);
    if (result.ok) {
      this.handle.close(true);
    } else {
      this.error.set(result.message);
    }
  }
}
