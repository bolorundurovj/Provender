import { ProductPictureComponent } from '../product-picture/product-picture.component';
import { readPicture, type ProductPicture } from '../../platform/product-picture';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CLOCK } from '../../core/clock/clock';
import { CreateAdapters } from '../../core/master-data/create-adapters';
import { ProductDrafts } from '../../core/products/product-drafts';
import {
  type BarcodeOwner,
  type FormChoice,
  type ProductFormData,
  ProductForms,
  defaultPurchaseDue,
  purchaseDueText,
} from '../../core/products/product-forms';
import { type ProductFormValues, type ProductSave } from '../../core/products/product-save';
import { BookingNotices } from '../../core/transactions/booking-notices';
import { NOTIFIER } from '../../core/notifications/notifier';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../button/button.component';
import { ChipComponent } from '../chip/chip.component';
import { CreateInPlace } from '../create/create-in-place.service';
import { type SegmentOption, SegmentedComponent } from '../forms/segmented.component';
import { type SelectOption, SelectFieldComponent } from '../forms/select-field.component';
import { StepperComponent } from '../forms/stepper.component';
import { SwitchComponent } from '../forms/switch.component';
import { TextFieldComponent } from '../forms/text-field.component';
import { IconComponent } from '../icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';
import { OverlayService } from '../overlay/overlay.service';
import {
  type SaveResult,
  SavingDialogComponent,
  type SavingDialogData,
} from './saving-dialog.component';

export interface ProductFormDialogData {
  readonly picture?: ProductPicture;
  readonly data: ProductFormData;
  // Barcodes that came from a scan, labelled "From the scan" or with the lookup source.
  readonly scanned: readonly string[];
  readonly barcodeNotes?: Readonly<Record<string, string>>;
  readonly keepDraft: boolean;
}

export interface SavedProduct {
  readonly productId: number;
  readonly name: string;
  readonly purchase: { readonly amount: string; readonly transactionId: string } | null;
}

type DueType = ProductFormValues['dueType'];

type DuplicateBarcode = BarcodeOwner & { readonly barcode: string };

// Select fields cannot hold null, so 0 stands for "none".
const NONE = 0;

const DUE_TYPES: readonly SegmentOption<DueType>[] = [
  { value: 'bestBefore', label: 'Best before date' },
  { value: 'expiration', label: 'Expiration date' },
];

const DUE_HINTS: Readonly<Record<DueType, string>> = {
  bestBefore: 'After the date the product is shown as overdue, but can still be used.',
  expiration: 'After the date the product is shown as expired and should be consumed as spoiled.',
};

function trigger(event: Event): HTMLElement | null {
  return event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
}

function options(list: readonly FormChoice[], none: string): SelectOption<number>[] {
  return [{ value: NONE, label: none }, ...list.map((c) => ({ value: c.id, label: c.label }))];
}

function price(text: string): number | null {
  const value = Number.parseFloat(text);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function orNull(id: number | null): number | null {
  return id === null || id === NONE ? null : id;
}

// Android board PRODUCT FORM (full screen, one column) and web board PRODUCT FORM DRAWER (wide,
// two columns, draft kept on this device). Related items are created in place (R-CIP-1, W5).
@Component({
  selector: 'pv-product-form',
  imports: [
    ProductPictureComponent,
    ButtonComponent,
    ChipComponent,
    IconComponent,
    NgTemplateOutlet,
    ReactiveFormsModule,
    SegmentedComponent,
    SelectFieldComponent,
    StepperComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  templateUrl: './product-form.component.html',
  styleUrl: './product-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFormComponent {
  protected readonly handle = inject<OverlayHandle<SavedProduct>>(OVERLAY_HANDLE);
  private readonly dialog = inject<ProductFormDialogData>(OVERLAY_DATA);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly forms = inject(ProductForms);
  private readonly drafts = inject(ProductDrafts);
  private readonly adapters = inject(CreateAdapters);
  private readonly createInPlace = inject(CreateInPlace);
  private readonly overlays = inject(OverlayService);
  private readonly notices = inject(BookingNotices);
  private readonly notifier = inject(NOTIFIER);
  private readonly now = inject(CLOCK);

  protected readonly data = this.dialog.data;
  protected readonly picture = signal<ProductPicture | null>(this.dialog.picture ?? null);
  protected async selectPicture(field: HTMLInputElement): Promise<void> {
    const file = field.files?.[0];
    if (!file) return;
    field.value = '';
    const image = await readPicture(file);
    if (image) this.picture.set(image);
    else this.notifier.show({ message: 'Choose a JPEG, PNG or WebP picture up to 20 MB.' });
  }
  protected readonly creating = this.data.editId === null;
  protected readonly title = this.creating ? 'New product' : 'Edit product';
  protected readonly keepDraft = this.dialog.keepDraft;
  protected readonly dueTypes = DUE_TYPES;
  protected readonly groups = signal<readonly FormChoice[]>(this.data.groups);
  protected readonly locations = signal<readonly FormChoice[]>(this.data.locations);
  protected readonly units = signal(this.data.units);
  protected readonly newGroupId = signal<number | null>(null);
  protected readonly barcodes = signal<readonly string[]>(this.data.values.barcodes);
  protected readonly barcodeEntry = signal(!this.android);
  protected readonly saving = signal(false);
  protected readonly duplicate = signal<DuplicateBarcode | null>(null);
  private readonly moves = signal<readonly DuplicateBarcode[]>([]);
  private readonly router = inject(Router);
  private previous: ProductSave | null = null;

  protected readonly stores = signal<readonly FormChoice[]>(this.data.stores);
  protected readonly storeOptions = computed(() => options(this.stores(), 'None'));
  protected readonly parentOptions = options(this.data.products, 'None');
  protected readonly purchaseUnitOptions = computed(() =>
    options(this.units(), 'Same as the stock unit'),
  );

  protected readonly form = new FormGroup({
    name: new FormControl(this.data.values.name, { nonNullable: true }),
    groupId: new FormControl<number | null>(this.data.values.groupId),
    locationId: new FormControl(this.data.values.locationId, { nonNullable: true }),
    unitId: new FormControl(this.data.values.unitId, { nonNullable: true }),
    minStockAmount: new FormControl(this.data.values.minStockAmount, { nonNullable: true }),
    defaultDueDays: new FormControl(this.data.values.defaultDueDays, { nonNullable: true }),
    dueType: new FormControl<DueType>(this.data.values.dueType, { nonNullable: true }),
    dueDaysAfterOpen: new FormControl(this.data.values.dueDaysAfterOpen, { nonNullable: true }),
    dueDaysAfterFreezing: new FormControl(this.data.values.dueDaysAfterFreezing, {
      nonNullable: true,
    }),
    quickConsumeAmount: new FormControl(this.data.values.quickConsumeAmount, {
      nonNullable: true,
    }),
    storeId: new FormControl(this.data.values.storeId ?? NONE, { nonNullable: true }),
    purchaseUnitId: new FormControl(this.data.values.purchaseUnitId ?? NONE, {
      nonNullable: true,
    }),
    parentProductId: new FormControl(this.data.values.parentProductId ?? NONE, {
      nonNullable: true,
    }),
    purchase: new FormControl(this.creating && this.data.values.purchaseAmount !== null, {
      nonNullable: true,
    }),
    purchaseAmount: new FormControl(this.data.values.purchaseAmount ?? 1, { nonNullable: true }),
    purchaseDue: new FormControl(
      this.data.values.purchaseDueDate ??
        defaultPurchaseDue(this.data.values.defaultDueDays, this.now()),
      { nonNullable: true },
    ),
    purchasePrice: new FormControl(
      typeof this.data.values.purchasePrice === 'number'
        ? this.data.values.purchasePrice.toFixed(2)
        : '',
      { nonNullable: true },
    ),
    barcode: new FormControl('', { nonNullable: true }),
  });

  protected readonly raw = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  protected readonly groupText = computed(
    () =>
      this.groups().find((group) => group.id === this.raw().groupId)?.label ??
      'Choose a product group',
  );
  protected readonly groupIsNew = computed(
    () => this.newGroupId() !== null && this.newGroupId() === this.raw().groupId,
  );
  protected readonly storeText = computed(
    () => this.stores().find((store) => store.id === this.raw().storeId)?.label ?? 'No store',
  );
  protected readonly dueTypeHint = computed(() => DUE_HINTS[this.raw().dueType ?? 'bestBefore']);
  protected readonly nameMissing = computed(() => (this.raw().name ?? '').trim() === '');
  protected readonly purchaseUnit = computed(() => this.unitText(this.raw().purchaseAmount ?? 1));
  protected readonly stockUnit = computed(() => this.unitText(1));
  protected readonly hasStore = computed(() => orNull(this.raw().storeId ?? NONE) !== null);
  protected readonly purchaseNote = computed(() => {
    const place = this.locations().find((l) => l.id === this.raw().locationId)?.label ?? '';
    const due = purchaseDueText(this.raw().defaultDueDays ?? 0, this.now(), this.chosenDue());
    return this.android ? `Into ${place} · due ${due}` : `into ${place}, due ${due}`;
  });
  protected readonly amountText = computed(
    () => `${String(this.raw().purchaseAmount ?? 1)} ${this.purchaseUnit()}`,
  );
  private readonly purchaseLabel = computed(() => `Purchase ${this.amountText()}`);
  protected readonly saveLabel = computed(() => {
    if (!this.creating) return 'Save changes';
    return this.raw().purchase ? `Save and purchase ${this.amountText()}` : 'Save product';
  });

  protected readonly duplicateText = computed(() => {
    const name = (this.raw().name ?? '').trim();
    const doing = this.creating ? 'creating' : 'editing';
    const subject = name === '' ? `You are ${doing} a new product.` : `You are ${doing} “${name}”.`;
    return `${subject} In Grocy a barcode can belong to only one product.`;
  });

  private dueDays = this.data.values.defaultDueDays;

  constructor() {
    void this.checkScanned();
    // The purchase due date follows the default due days until a date is picked.
    this.form.controls.defaultDueDays.valueChanges.pipe(takeUntilDestroyed()).subscribe((days) => {
      const due = this.form.controls.purchaseDue;
      if (due.value === '' || due.value === defaultPurchaseDue(this.dueDays, this.now())) {
        due.setValue(defaultPurchaseDue(days, this.now()));
      }
      this.dueDays = days;
    });
    if (this.keepDraft) {
      this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
        this.drafts.write(this.values(), this.data.editId);
      });
    }
  }

  protected barcodeNote(code: string): string {
    const moved = this.moves().find((move) => move.barcode === code);
    if (moved) return `Moved from ${moved.productName}`;
    const lookupNote = this.dialog.barcodeNotes?.[code];
    if (lookupNote) return lookupNote;
    return this.creating && this.dialog.scanned.includes(code) ? 'From the scan' : '';
  }

  protected async pickGroup(event: Event): Promise<void> {
    const result = await this.createInPlace.select(
      {
        title: 'Product group',
        placeholder: 'Search or type a new group',
        options: this.groups(),
        selectedId: this.form.controls.groupId.value,
        adapter: this.adapters.for('group'),
      },
      trigger(event),
    );
    if (!result) return;
    if (result.created) {
      this.groups.update((list) => [...list, { id: result.id, label: result.name }]);
      this.newGroupId.set(result.id);
    }
    this.form.controls.groupId.setValue(result.id);
  }

  protected async pickStore(event: Event): Promise<void> {
    const result = await this.createInPlace.select(
      {
        title: 'Store',
        placeholder: 'Search or type a new store',
        options: this.stores(),
        selectedId: orNull(this.form.controls.storeId.value),
        adapter: this.adapters.for('store'),
      },
      trigger(event),
    );
    if (!result) return;
    if (result.created)
      this.stores.update((list) => [...list, { id: result.id, label: result.name }]);
    this.form.controls.storeId.setValue(result.id);
  }

  protected async newLocation(event: Event): Promise<void> {
    const created = await this.createInPlace.create(this.adapters.for('location'), trigger(event));
    if (!created) return;
    this.locations.update((list) => [...list, { id: created.id, label: created.name }]);
    this.form.controls.locationId.setValue(created.id);
  }

  protected async newUnit(event: Event): Promise<void> {
    const created = await this.createInPlace.create(this.adapters.for('unit'), trigger(event));
    if (!created) return;
    this.units.update((list) => [
      ...list,
      { id: created.id, label: created.name, plural: created.name },
    ]);
    this.form.controls.unitId.setValue(created.id);
  }

  protected async addBarcode(event?: Event): Promise<void> {
    event?.preventDefault();
    const code = this.form.controls.barcode.value.trim();
    this.form.controls.barcode.setValue('');
    if (code === '' || this.barcodes().includes(code)) return;
    const owner = await this.forms.barcodeOwner(this.data, code);
    if (owner) {
      this.duplicate.set({ ...owner, barcode: code });
    } else {
      this.barcodes.update((list) => [...list, code]);
    }
  }

  protected moveBarcode(): void {
    const duplicate = this.duplicate();
    if (!duplicate) return;
    this.moves.update((list) => [...list, duplicate]);
    this.barcodes.update((list) => [...list, duplicate.barcode]);
    this.duplicate.set(null);
  }

  protected async openOwner(): Promise<void> {
    const duplicate = this.duplicate();
    if (!duplicate) return;
    this.handle.close();
    await this.router.navigate(['/stock', duplicate.productId]);
  }

  // Scanned barcodes that belong to another product wait for the user's choice (States S4).
  private async checkScanned(): Promise<void> {
    for (const code of this.barcodes()) {
      if (!this.dialog.scanned.includes(code)) continue;
      const owner = await this.forms.barcodeOwner(this.data, code);
      if (owner) {
        this.barcodes.update((list) => list.filter((entry) => entry !== code));
        this.duplicate.set({ ...owner, barcode: code });
        return;
      }
    }
  }

  protected cancel(): void {
    if (this.keepDraft) this.drafts.clear(this.data.editId);
    this.handle.close();
  }

  protected async save(): Promise<void> {
    this.form.controls.name.markAsTouched();
    if (this.saving() || this.nameMissing()) return;
    await this.addBarcode();
    if (this.duplicate()) return;
    const values = { ...this.values(), picture: this.picture() };
    const save = this.forms.save(
      this.data,
      values,
      this.purchaseLabel(),
      this.previous,
      this.moves(),
      this.dialog.barcodeNotes,
    );
    this.saving.set(true);
    const result = await this.overlays.open<SaveResult, SavingDialogData>(SavingDialogComponent, {
      kind: 'dialog',
      label: 'Saving to Grocy',
      data: { save },
    }).closed;
    this.saving.set(false);
    const productId = save.productId;
    if (result === undefined || productId === null) {
      // Closed after a failure: the next save continues from what this one stored.
      this.previous = productId === null ? this.previous : save;
      return;
    }
    if (this.keepDraft) this.drafts.clear(this.data.editId);
    this.announce(values.name.trim(), save, result);
    const purchase = save.purchase;
    this.handle.close({
      productId,
      name: values.name.trim(),
      purchase: purchase
        ? {
            amount: this.amountText(),
            transactionId: purchase.result.transactionId,
          }
        : null,
    });
  }

  private announce(name: string, save: ProductSave, result: SaveResult): void {
    const purchase = save.purchase;
    if (!this.creating) {
      this.notifier.show({ message: 'Product saved' });
    } else if (purchase && result === 'saved') {
      this.notices.saved(`${name} created and ${this.amountText()} added to stock`, purchase);
    } else {
      this.notifier.show({ message: `${name} created` });
    }
  }

  private unitText(amount: number): string {
    const unit = this.units().find((u) => u.id === this.raw().unitId);
    return unit ? (amount === 1 ? unit.label : unit.plural) : '';
  }

  private chosenDue(): string | null {
    const raw = this.form.getRawValue();
    return raw.defaultDueDays >= 0 &&
      raw.purchaseDue !== '' &&
      raw.purchaseDue !== defaultPurchaseDue(raw.defaultDueDays, this.now())
      ? raw.purchaseDue
      : null;
  }

  private values(): ProductFormValues {
    const raw = this.form.getRawValue();
    return {
      name: raw.name,
      groupId: raw.groupId,
      locationId: raw.locationId,
      unitId: raw.unitId,
      purchaseUnitId: orNull(raw.purchaseUnitId),
      barcodes: this.barcodes(),
      minStockAmount: raw.minStockAmount,
      defaultDueDays: raw.defaultDueDays,
      dueType: raw.dueType,
      dueDaysAfterOpen: raw.dueDaysAfterOpen,
      dueDaysAfterFreezing: raw.dueDaysAfterFreezing,
      quickConsumeAmount: raw.quickConsumeAmount,
      storeId: orNull(raw.storeId),
      parentProductId: orNull(raw.parentProductId),
      purchaseAmount: this.creating && raw.purchase ? raw.purchaseAmount : null,
      purchaseDueDate: this.creating && raw.purchase ? this.chosenDue() : null,
      purchasePrice: this.creating && raw.purchase ? price(raw.purchasePrice) : null,
    };
  }
}
