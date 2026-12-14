import * as v from 'valibot';
import { type EntityDefinition } from './objects';
import {
  DUE_TYPE_CODES,
  DUE_TYPES,
  flag,
  flagValue,
  id,
  nullableId,
  nullableText,
} from './schema-helpers';
import { type DueType } from './stock.models';

export interface NamedRecord {
  readonly id: number;
  readonly name: string;
  readonly description: string | null;
  readonly active: boolean;
}

export interface NamedInput {
  readonly name: string;
  readonly description?: string;
}

const namedFields = {
  id,
  name: v.string(),
  description: nullableText,
  active: v.optional(flag, 1),
};

function named(row: {
  id: number;
  name: string;
  description: string | null;
  active: boolean;
}): NamedRecord {
  return { id: row.id, name: row.name, description: row.description, active: row.active };
}

const namedColumns = { name: 'name', description: 'description' } as const;

export const productGroups: EntityDefinition<NamedRecord, NamedInput> = {
  name: 'product_groups',
  schema: v.pipe(v.object(namedFields), v.transform(named)),
  toFields: (input) => ({ name: input.name, description: input.description }),
  fieldOfColumn: namedColumns,
};

export const stores: EntityDefinition<NamedRecord, NamedInput> = {
  ...productGroups,
  name: 'shopping_locations',
};

export interface Location extends NamedRecord {
  readonly isFreezer: boolean;
}

export interface LocationInput extends NamedInput {
  readonly isFreezer?: boolean;
}

export const locations: EntityDefinition<Location, LocationInput> = {
  name: 'locations',
  schema: v.pipe(
    v.object({ ...namedFields, is_freezer: flag }),
    v.transform((row): Location => ({ ...named(row), isFreezer: row.is_freezer })),
  ),
  toFields: (input) => ({
    name: input.name,
    description: input.description,
    is_freezer: flagValue(input.isFreezer),
  }),
  fieldOfColumn: { ...namedColumns, is_freezer: 'isFreezer' },
};

export interface QuantityUnitRecord extends NamedRecord {
  readonly namePlural: string | null;
}

export interface QuantityUnitInput extends NamedInput {
  readonly namePlural?: string;
}

export const quantityUnits: EntityDefinition<QuantityUnitRecord, QuantityUnitInput> = {
  name: 'quantity_units',
  schema: v.pipe(
    v.object({ ...namedFields, name_plural: nullableText }),
    v.transform((row): QuantityUnitRecord => ({ ...named(row), namePlural: row.name_plural })),
  ),
  toFields: (input) => ({
    name: input.name,
    name_plural: input.namePlural,
    description: input.description,
  }),
  fieldOfColumn: { ...namedColumns, name_plural: 'namePlural' },
};

export interface ShoppingList {
  readonly id: number;
  readonly name: string;
  readonly description: string | null;
}

export const shoppingLists: EntityDefinition<ShoppingList, NamedInput> = {
  name: 'shopping_lists',
  schema: v.pipe(
    v.object({ id, name: v.string(), description: nullableText }),
    v.transform((row): ShoppingList => ({
      id: row.id,
      name: row.name,
      description: row.description,
    })),
  ),
  toFields: (input) => ({ name: input.name, description: input.description }),
  fieldOfColumn: namedColumns,
};

export interface QuantityUnitConversion {
  readonly id: number;
  readonly fromUnitId: number;
  readonly toUnitId: number;
  readonly factor: number;
  readonly productId: number | null;
}

export interface QuantityUnitConversionInput {
  readonly fromUnitId: number;
  readonly toUnitId: number;
  readonly factor: number;
  readonly productId?: number;
}

export const quantityUnitConversions: EntityDefinition<
  QuantityUnitConversion,
  QuantityUnitConversionInput
> = {
  name: 'quantity_unit_conversions',
  schema: v.pipe(
    v.object({ id, from_qu_id: id, to_qu_id: id, factor: v.number(), product_id: nullableId }),
    v.transform((row): QuantityUnitConversion => ({
      id: row.id,
      fromUnitId: row.from_qu_id,
      toUnitId: row.to_qu_id,
      factor: row.factor,
      productId: row.product_id,
    })),
  ),
  toFields: (input) => ({
    from_qu_id: input.fromUnitId,
    to_qu_id: input.toUnitId,
    factor: input.factor,
    product_id: input.productId,
  }),
  fieldOfColumn: { from_qu_id: 'fromUnitId', to_qu_id: 'toUnitId', factor: 'factor' },
};

export interface ProductBarcode {
  readonly id: number;
  readonly productId: number;
  readonly barcode: string;
  readonly quantityUnitId: number | null;
  readonly amount: number | null;
  readonly storeId: number | null;
  readonly note: string | null;
}

export interface ProductBarcodeInput {
  readonly productId: number;
  readonly barcode: string;
  readonly quantityUnitId?: number;
  readonly amount?: number;
  readonly storeId?: number;
  readonly note?: string;
}

export const productBarcodes: EntityDefinition<ProductBarcode, ProductBarcodeInput> = {
  name: 'product_barcodes',
  schema: v.pipe(
    v.object({
      id,
      product_id: id,
      barcode: v.string(),
      qu_id: nullableId,
      amount: v.nullable(v.number()),
      shopping_location_id: nullableId,
      note: nullableText,
    }),
    v.transform((row): ProductBarcode => ({
      id: row.id,
      productId: row.product_id,
      barcode: row.barcode,
      quantityUnitId: row.qu_id,
      amount: row.amount,
      storeId: row.shopping_location_id,
      note: row.note,
    })),
  ),
  toFields: (input) => ({
    product_id: input.productId,
    barcode: input.barcode,
    qu_id: input.quantityUnitId,
    amount: input.amount,
    shopping_location_id: input.storeId,
    note: input.note,
  }),
  fieldOfColumn: { product_id: 'productId', barcode: 'barcode', qu_id: 'quantityUnitId' },
};

export interface ProductRecord {
  readonly pictureFileName?: string | null;
  readonly id: number;
  readonly name: string;
  readonly description: string | null;
  readonly productGroupId: number | null;
  readonly locationId: number;
  readonly storeId: number | null;
  readonly quantityUnitStockId: number;
  readonly quantityUnitPurchaseId: number;
  readonly minStockAmount: number;
  readonly dueType: DueType;
  readonly defaultDueDays: number;
  readonly defaultDueDaysAfterOpen: number;
  readonly defaultDueDaysAfterFreezing: number;
  readonly quickConsumeAmount: number;
  readonly parentProductId: number | null;
  readonly active: boolean;
}

export interface ProductInput {
  readonly pictureFileName?: string;
  readonly name: string;
  readonly description?: string;
  readonly productGroupId?: number;
  readonly locationId: number;
  readonly storeId?: number;
  readonly quantityUnitStockId: number;
  readonly quantityUnitPurchaseId?: number;
  readonly minStockAmount?: number;
  readonly dueType?: DueType;
  readonly defaultDueDays?: number;
  readonly defaultDueDaysAfterOpen?: number;
  readonly defaultDueDaysAfterFreezing?: number;
  readonly quickConsumeAmount?: number;
  readonly parentProductId?: number;
}

export const products: EntityDefinition<ProductRecord, ProductInput> = {
  name: 'products',
  schema: v.pipe(
    v.object({
      id,
      name: v.string(),
      picture_file_name: v.optional(nullableText),
      description: nullableText,
      product_group_id: nullableId,
      location_id: id,
      shopping_location_id: nullableId,
      qu_id_stock: id,
      qu_id_purchase: id,
      min_stock_amount: v.number(),
      due_type: v.picklist([1, 2]),
      default_best_before_days: v.number(),
      default_best_before_days_after_open: v.number(),
      default_best_before_days_after_freezing: v.number(),
      quick_consume_amount: v.number(),
      parent_product_id: nullableId,
      active: flag,
    }),
    v.transform((row): ProductRecord => ({
      ...(row.picture_file_name ? { pictureFileName: row.picture_file_name } : {}),
      id: row.id,
      name: row.name,
      description: row.description,
      productGroupId: row.product_group_id,
      locationId: row.location_id,
      storeId: row.shopping_location_id,
      quantityUnitStockId: row.qu_id_stock,
      quantityUnitPurchaseId: row.qu_id_purchase,
      minStockAmount: row.min_stock_amount,
      dueType: DUE_TYPES[row.due_type],
      defaultDueDays: row.default_best_before_days,
      defaultDueDaysAfterOpen: row.default_best_before_days_after_open,
      defaultDueDaysAfterFreezing: row.default_best_before_days_after_freezing,
      quickConsumeAmount: row.quick_consume_amount,
      parentProductId: row.parent_product_id,
      active: row.active,
    })),
  ),
  toFields: (input) => {
    const stockUnit = input.quantityUnitStockId;
    const purchaseUnit = input.quantityUnitPurchaseId ?? stockUnit;
    return {
      name: input.name,
      description: input.description,
      product_group_id: input.productGroupId,
      location_id: input.locationId,
      shopping_location_id: input.storeId,
      qu_id_stock: stockUnit,
      qu_id_purchase: purchaseUnit,
      qu_id_consume: stockUnit,
      qu_id_price: stockUnit,
      min_stock_amount: input.minStockAmount,
      due_type: input.dueType && DUE_TYPE_CODES[input.dueType],
      default_best_before_days: input.defaultDueDays,
      default_best_before_days_after_open: input.defaultDueDaysAfterOpen,
      default_best_before_days_after_freezing: input.defaultDueDaysAfterFreezing,
      quick_consume_amount: input.quickConsumeAmount,
      picture_file_name: input.pictureFileName,
      parent_product_id: input.parentProductId,
    };
  },
  fieldOfColumn: {
    name: 'name',
    location_id: 'locationId',
    qu_id_stock: 'quantityUnitStockId',
    qu_id_purchase: 'quantityUnitPurchaseId',
    product_group_id: 'productGroupId',
  },
};
