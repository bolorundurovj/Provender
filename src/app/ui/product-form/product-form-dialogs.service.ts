import type { ProductPicture } from '../../platform/product-picture';
import { Injectable, inject } from '@angular/core';
import { NOTIFIER } from '../../core/notifications/notifier';
import { ProductDrafts } from '../../core/products/product-drafts';
import { ProductForms } from '../../core/products/product-forms';
import { type ProductFormValues } from '../../core/products/product-save';
import { StockStore } from '../../core/stock/stock.store';
import { UI_PLATFORM } from '../../platform/platform';
import { OverlayService } from '../overlay/overlay.service';
import {
  ProductFormComponent,
  type ProductFormDialogData,
  type SavedProduct,
} from './product-form.component';

// Opens the product form: full screen on Android, the wide right drawer on the web.
@Injectable({ providedIn: 'root' })
export class ProductFormDialogs {
  private readonly forms = inject(ProductForms);
  private readonly drafts = inject(ProductDrafts);
  private readonly overlays = inject(OverlayService);
  private readonly notifier = inject(NOTIFIER);
  private readonly stock = inject(StockStore);
  private readonly android = inject(UI_PLATFORM) === 'android';

  // A seed (from a scan) starts a fresh product; otherwise the web form resumes its draft.
  create(
    trigger: HTMLElement | null = null,
    seed: Partial<ProductFormValues> | null = null,
    picture: ProductPicture | null = null,
    barcodeNotes: Readonly<Record<string, string>> = {},
  ): Promise<SavedProduct | null> {
    const draft = this.android || seed !== null ? null : this.drafts.read();
    return this.open(
      null,
      draft ?? seed ?? {},
      seed?.barcodes ?? [],
      trigger,
      picture,
      barcodeNotes,
    );
  }

  edit(productId: number, trigger: HTMLElement | null = null): Promise<SavedProduct | null> {
    const draft = this.android ? null : this.drafts.read(productId);
    return this.open(productId, draft ?? {}, [], trigger);
  }

  linkBarcode(
    productId: number,
    code: string,
    trigger: HTMLElement,
    note?: string | null,
  ): Promise<SavedProduct | null> {
    return this.open(
      productId,
      this.drafts.read(productId) ?? {},
      [code],
      trigger,
      null,
      note ? { [code]: note } : {},
    );
  }

  private async open(
    editId: number | null,
    seed: Partial<ProductFormValues>,
    scanned: readonly string[],
    trigger: HTMLElement | null,
    picture: ProductPicture | null = null,
    barcodeNotes: Readonly<Record<string, string>> = {},
  ): Promise<SavedProduct | null> {
    const data = await this.forms.load(editId, seed);
    if (!('values' in data)) {
      const reason = ('message' in data ? data.message : null) ?? data.kind;
      const name = editId === null ? 'New product' : 'Edit product';
      this.notifier.show({ message: `${name} could not be opened: ${reason}` });
      return null;
    }
    const form =
      editId !== null && scanned.length
        ? {
            ...data,
            values: {
              ...data.values,
              barcodes: [...new Set([...data.values.barcodes, ...scanned])],
            },
          }
        : data;
    const saved = await this.overlays.open<SavedProduct, ProductFormDialogData>(
      ProductFormComponent,
      {
        kind: this.android ? 'fullscreen' : 'wide-drawer',
        label: editId === null ? 'New product' : 'Edit product',
        data: {
          data: form,
          scanned,
          keepDraft: !this.android,
          ...(picture ? { picture } : {}),
          ...(Object.keys(barcodeNotes).length ? { barcodeNotes } : {}),
        },
        trigger,
      },
    ).closed;
    if (saved) {
      void this.stock.refresh();
    }
    return saved ?? null;
  }
}
