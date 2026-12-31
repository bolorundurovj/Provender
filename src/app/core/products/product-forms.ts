import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type ApiError } from '../../api/core/api-error';
import {
  locations,
  productBarcodes,
  productGroups,
  products,
  quantityUnits,
  stores,
} from '../../api/grocy/master-data';
import { getObject, listObjects } from '../../api/grocy/objects';
import { addDays } from '../../api/grocy/stock-status';
import { CLOCK, localIsoDate } from '../clock/clock';
import { formatDueDate } from '../stock/format';
import { TransactionCoordinator } from '../transactions/transaction-coordinator';
import { type BarcodeMove, type ProductFormValues, ProductSave } from './product-save';

export interface FormChoice {
  readonly id: number;
  readonly label: string;
  readonly meta?: string;
}

export interface UnitChoice extends FormChoice {
  readonly plural: string;
}

export interface ProductFormData {
  readonly pictureFileName?: string | null;
  readonly editId: number | null;
  readonly groups: readonly FormChoice[];
  readonly locations: readonly FormChoice[];
  readonly units: readonly UnitChoice[];
  readonly stores: readonly FormChoice[];
  readonly products: readonly FormChoice[];
  readonly existingBarcodes: readonly string[];
  readonly values: ProductFormValues;
}

export interface BarcodeOwner {
  readonly barcodeId: number;
  readonly productId: number;
  readonly productName: string;
}

export function defaultPurchaseDue(dueDays: number, now: Date): string {
  return dueDays < 0 ? '' : addDays(localIsoDate(now), dueDays);
}

export function purchaseDueText(dueDays: number, now: Date, chosen: string | null = null): string {
  return dueDays < 0 ? 'never' : formatDueDate(chosen ?? defaultPurchaseDue(dueDays, now), now);
}

function known(list: readonly FormChoice[], id: number | null): boolean {
  return id !== null && list.some((choice) => choice.id === id);
}

const DEFAULTS: Omit<ProductFormValues, 'locationId' | 'unitId'> = {
  name: '',
  groupId: null,
  purchaseUnitId: null,
  barcodes: [],
  minStockAmount: 0,
  defaultDueDays: 7,
  dueType: 'bestBefore',
  dueDaysAfterOpen: 0,
  dueDaysAfterFreezing: 0,
  quickConsumeAmount: 1,
  storeId: null,
  parentProductId: null,
  purchaseAmount: 1,
};

// Data for the product form (G2, P3, P8) and the multi-step save behind it.
@Injectable({ providedIn: 'root' })
export class ProductForms {
  private readonly api = inject(Api);
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly now = inject(CLOCK);

  async load(
    editId: number | null,
    seed: Partial<ProductFormValues> = {},
  ): Promise<ProductFormData | ApiError> {
    const [groupList, locationList, unitList, storeList, productList] = await Promise.all([
      this.api.request(listObjects(productGroups)),
      this.api.request(listObjects(locations)),
      this.api.request(listObjects(quantityUnits)),
      this.api.request(listObjects(stores)),
      this.api.request(listObjects(products)),
    ]);
    for (const result of [groupList, locationList, unitList]) {
      if (!result.ok) return result.error;
    }
    const all = productList.ok ? productList.value : [];
    const count = (groupId: number): string => {
      const n = all.filter((product) => product.productGroupId === groupId).length;
      return `${String(n)} ${n === 1 ? 'product' : 'products'}`;
    };
    const named = (rows: readonly { id: number; name: string }[]): FormChoice[] =>
      rows.map((row) => ({ id: row.id, label: row.name }));
    const groups = groupList.ok
      ? groupList.value.map((group) => ({ id: group.id, label: group.name, meta: count(group.id) }))
      : [];
    const places = locationList.ok ? named(locationList.value) : [];
    const units = unitList.ok
      ? unitList.value.map((unit) => ({
          id: unit.id,
          label: unit.name,
          plural: unit.namePlural ?? unit.name,
        }))
      : [];
    const seeded: ProductFormValues = {
      ...DEFAULTS,
      locationId: places[0]?.id ?? 0,
      unitId: units[0]?.id ?? 0,
      ...seed,
    };
    const others = named(all);
    const storeChoices = storeList.ok ? named(storeList.value) : [];
    // A restored draft can name items deleted since; those fall back to the defaults.
    const base: ProductFormValues = {
      ...seeded,
      groupId: known(groups, seeded.groupId) ? seeded.groupId : null,
      locationId: known(places, seeded.locationId) ? seeded.locationId : (places[0]?.id ?? 0),
      unitId: known(units, seeded.unitId) ? seeded.unitId : (units[0]?.id ?? 0),
      purchaseUnitId: known(units, seeded.purchaseUnitId) ? seeded.purchaseUnitId : null,
      storeId: known(storeChoices, seeded.storeId) ? seeded.storeId : null,
      parentProductId: known(others, seeded.parentProductId) ? seeded.parentProductId : null,
    };
    let values = base;
    let pictureFileName: string | null = null;
    let existingBarcodes: string[] = [];
    if (editId !== null) {
      const [record, barcodes] = await Promise.all([
        this.api.request(getObject(products, editId)),
        this.api.request(listObjects(productBarcodes, { where: { product_id: editId } })),
      ]);
      if (!record.ok) return record.error;
      const product = record.value;
      pictureFileName = product.pictureFileName ?? null;
      existingBarcodes = barcodes.ok
        ? barcodes.value.filter((row) => row.productId === editId).map((row) => row.barcode)
        : [];
      values = {
        ...base,
        name: product.name,
        groupId: product.productGroupId,
        locationId: product.locationId,
        unitId: product.quantityUnitStockId,
        purchaseUnitId: product.quantityUnitPurchaseId,
        barcodes: existingBarcodes,
        minStockAmount: product.minStockAmount,
        defaultDueDays: product.defaultDueDays,
        dueType: product.dueType,
        dueDaysAfterOpen: product.defaultDueDaysAfterOpen,
        dueDaysAfterFreezing: product.defaultDueDaysAfterFreezing,
        quickConsumeAmount: product.quickConsumeAmount,
        storeId: product.storeId,
        parentProductId: product.parentProductId,
        purchaseAmount: null,
        ...seed,
      };
    }
    return {
      editId,
      pictureFileName,
      groups,
      locations: places,
      units,
      stores: storeChoices,
      products: others.filter((product) => product.id !== editId),
      existingBarcodes,
      values,
    };
  }

  // The other product a barcode already belongs to (States S4), or null when it is free.
  async barcodeOwner(data: ProductFormData, barcode: string): Promise<BarcodeOwner | null> {
    const result = await this.api.request(listObjects(productBarcodes, { where: { barcode } }));
    const row = result.ok
      ? result.value.find((entry) => entry.productId !== data.editId)
      : undefined;
    if (!row) return null;
    let name = data.products.find((product) => product.id === row.productId)?.label;
    if (name === undefined) {
      const found = await this.api.request(getObject(products, row.productId));
      name = found.ok ? found.value.name : 'another product';
    }
    return { barcodeId: row.id, productId: row.productId, productName: name };
  }

  // A save after a failed attempt continues from what that attempt stored in Grocy, so the
  // product and its barcodes are not created twice.
  save(
    data: ProductFormData,
    values: ProductFormValues,
    purchaseLabel: string,
    previous: ProductSave | null = null,
    moves: readonly BarcodeMove[] = [],
    barcodeNotes: Readonly<Record<string, string>> = {},
  ): ProductSave {
    const editId = previous?.productId ?? data.editId;
    return new ProductSave(
      this.api,
      this.coordinator,
      values,
      {
        editId,
        uploadedPicture: previous?.uploadedPicture ?? null,
        knownBarcodes: previous ? previous.knownBarcodes : data.existingBarcodes,
        moves,
        barcodeNotes,
        purchaseLabel: data.editId === null ? purchaseLabel : null,
      },
      localIsoDate(this.now()),
    );
  }
}
