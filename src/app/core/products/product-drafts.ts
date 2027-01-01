import { Injectable, inject } from '@angular/core';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { type ProductFormValues } from './product-save';

export const PRODUCT_DRAFT_KEY = 'provender.product-draft';

export function productDraftKey(editId: number | null): string {
  return editId === null ? PRODUCT_DRAFT_KEY : `${PRODUCT_DRAFT_KEY}:${String(editId)}`;
}

const NUMBERS = [
  'locationId',
  'unitId',
  'minStockAmount',
  'defaultDueDays',
  'dueDaysAfterOpen',
  'dueDaysAfterFreezing',
  'quickConsumeAmount',
] as const;
const OPTIONAL_NUMBERS = [
  'groupId',
  'purchaseUnitId',
  'storeId',
  'parentProductId',
  'purchaseAmount',
] as const;

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parse(text: string): ProductFormValues | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const draft = value as Record<string, unknown>;
  const valid =
    typeof draft['name'] === 'string' &&
    (draft['dueType'] === 'bestBefore' || draft['dueType'] === 'expiration') &&
    Array.isArray(draft['barcodes']) &&
    draft['barcodes'].every((code) => typeof code === 'string') &&
    NUMBERS.every((key) => isNumber(draft[key])) &&
    OPTIONAL_NUMBERS.every((key) => draft[key] === null || isNumber(draft[key])) &&
    (draft['purchasePrice'] === undefined ||
      draft['purchasePrice'] === null ||
      isNumber(draft['purchasePrice'])) &&
    (draft['purchaseDueDate'] === undefined ||
      draft['purchaseDueDate'] === null ||
      (typeof draft['purchaseDueDate'] === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(draft['purchaseDueDate'])));
  return valid ? (draft as unknown as ProductFormValues) : null;
}

// The web product form keeps an unsaved new product on this device until it is saved or
// cancelled, so a reload does not lose it (w-pform).
@Injectable({ providedIn: 'root' })
export class ProductDrafts {
  private readonly store = inject(PREFERENCE_STORE);

  read(editId: number | null = null): ProductFormValues | null {
    const text = this.store.get(productDraftKey(editId));
    return text === null ? null : parse(text);
  }

  write(values: ProductFormValues, editId: number | null = null): void {
    this.store.set(productDraftKey(editId), JSON.stringify(values));
  }

  clear(editId: number | null = null): void {
    this.store.remove(productDraftKey(editId));
  }
}
