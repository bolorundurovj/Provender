import * as v from 'valibot';
import {
  type DueType,
  type ExternalProduct,
  type MissingProduct,
  NEVER_DUE_DATE,
  type ProductDetails,
  type ProductSummary,
  type QuantityUnit,
  type StockAtLocation,
  type StockEntry,
  type StockItem,
  type StockLogEntry,
  type VolatileStock,
} from './stock.models';

const id = v.pipe(v.number(), v.integer());
const nullableId = v.nullable(id);
const flag = v.pipe(
  v.picklist([0, 1]),
  v.transform((value) => value === 1),
);
const date = v.pipe(v.string(), v.isoDate());
const dueDate = v.pipe(
  v.nullable(date),
  v.transform((value) => (value === NEVER_DUE_DATE ? null : value)),
);

const DUE_TYPES: Readonly<Record<1 | 2, DueType>> = { 1: 'bestBefore', 2: 'expiration' };

export const productSchema = v.pipe(
  v.object({
    id,
    name: v.string(),
    product_group_id: nullableId,
    location_id: id,
    shopping_location_id: nullableId,
    qu_id_stock: id,
    qu_id_purchase: id,
    min_stock_amount: v.number(),
    due_type: v.picklist([1, 2]),
    default_best_before_days: v.number(),
    quick_consume_amount: v.number(),
    quick_open_amount: v.number(),
    picture_file_name: v.nullable(v.string()),
    active: flag,
  }),
  v.transform((p): ProductSummary => ({
    id: p.id,
    name: p.name,
    productGroupId: p.product_group_id,
    locationId: p.location_id,
    shoppingLocationId: p.shopping_location_id,
    quantityUnitStockId: p.qu_id_stock,
    quantityUnitPurchaseId: p.qu_id_purchase,
    minStockAmount: p.min_stock_amount,
    dueType: DUE_TYPES[p.due_type],
    defaultDueDays: p.default_best_before_days,
    quickConsumeAmount: p.quick_consume_amount,
    quickOpenAmount: p.quick_open_amount,
    pictureFileName: p.picture_file_name,
    active: p.active,
  })),
);

export const stockItemSchema = v.pipe(
  v.object({
    product_id: id,
    product: productSchema,
    amount: v.number(),
    amount_opened: v.number(),
    amount_aggregated: v.number(),
    value: v.number(),
    best_before_date: dueDate,
  }),
  v.transform((row): StockItem => ({
    productId: row.product_id,
    product: row.product,
    amount: row.amount,
    amountOpened: row.amount_opened,
    amountAggregated: row.amount_aggregated,
    value: row.value,
    nextDueDate: row.best_before_date,
  })),
);

export const stockSchema = v.array(stockItemSchema);

const missingProductSchema = v.pipe(
  v.object({
    id,
    name: v.string(),
    amount_missing: v.number(),
    is_partly_in_stock: flag,
  }),
  v.transform((row): MissingProduct => ({
    productId: row.id,
    name: row.name,
    amountMissing: row.amount_missing,
    partlyInStock: row.is_partly_in_stock,
  })),
);

export const volatileStockSchema = v.pipe(
  v.object({
    due_products: stockSchema,
    overdue_products: stockSchema,
    expired_products: stockSchema,
    missing_products: v.array(missingProductSchema),
  }),
  v.transform((volatile): VolatileStock => {
    const expiredIds = new Set(volatile.expired_products.map((item) => item.productId));
    return {
      dueSoon: volatile.due_products,
      overdue: volatile.overdue_products.filter((item) => !expiredIds.has(item.productId)),
      expired: volatile.expired_products,
      belowMin: volatile.missing_products,
    };
  }),
);

const quantityUnitSchema = v.pipe(
  v.object({ id, name: v.string(), name_plural: v.nullable(v.string()) }),
  v.transform((unit): QuantityUnit => ({
    id: unit.id,
    name: unit.name,
    namePlural: unit.name_plural,
  })),
);

export const productDetailsSchema = v.pipe(
  v.object({
    product: productSchema,
    product_barcodes: v.array(v.object({ barcode: v.string() })),
    stock_amount: v.number(),
    stock_amount_opened: v.number(),
    stock_value: v.number(),
    quantity_unit_stock: quantityUnitSchema,
    default_quantity_unit_purchase: quantityUnitSchema,
    last_price: v.nullable(v.number()),
    last_shopping_location_id: nullableId,
    default_shopping_location_id: nullableId,
    next_due_date: dueDate,
    last_purchased: v.nullable(date),
    last_used: v.nullable(date),
    location: v.nullable(v.object({ name: v.string() })),
  }),
  v.transform((d): ProductDetails => ({
    product: d.product,
    barcodes: d.product_barcodes.map((b) => b.barcode),
    stockAmount: d.stock_amount,
    stockAmountOpened: d.stock_amount_opened,
    stockValue: d.stock_value,
    quantityUnitStock: d.quantity_unit_stock,
    quantityUnitPurchase: d.default_quantity_unit_purchase,
    lastPrice: d.last_price,
    lastShoppingLocationId: d.last_shopping_location_id,
    defaultShoppingLocationId: d.default_shopping_location_id,
    nextDueDate: d.next_due_date,
    lastPurchased: d.last_purchased,
    lastUsed: d.last_used,
    locationName: d.location?.name ?? null,
  })),
);

export const stockEntriesSchema = v.array(
  v.pipe(
    v.object({
      id,
      stock_id: v.string(),
      product_id: id,
      amount: v.number(),
      open: flag,
      opened_date: v.nullable(date),
      best_before_date: dueDate,
      purchased_date: v.nullable(date),
      location_id: nullableId,
      shopping_location_id: nullableId,
      price: v.nullable(v.number()),
      note: v.nullable(v.string()),
    }),
    v.transform((e): StockEntry => ({
      id: e.id,
      stockId: e.stock_id,
      productId: e.product_id,
      amount: e.amount,
      open: e.open,
      openedDate: e.opened_date,
      dueDate: e.best_before_date,
      purchasedDate: e.purchased_date,
      locationId: e.location_id,
      shoppingLocationId: e.shopping_location_id,
      price: e.price,
      note: e.note,
    })),
  ),
);

export const stockLogEntrySchema = v.pipe(
  v.object({
    id,
    transaction_id: v.string(),
    correlation_id: v.nullable(v.string()),
    product_id: id,
    stock_id: v.string(),
    transaction_type: v.picklist([
      'purchase',
      'consume',
      'inventory-correction',
      'product-opened',
      'transfer_from',
      'transfer_to',
      'stock-edit-old',
      'stock-edit-new',
      'self-production',
    ]),
    amount: v.number(),
    spoiled: flag,
    undone: flag,
    undone_timestamp: v.nullable(v.string()),
    location_id: nullableId,
    user_id: id,
    row_created_timestamp: v.string(),
    best_before_date: dueDate,
    price: v.nullable(v.number()),
  }),
  v.transform((row): StockLogEntry => ({
    id: row.id,
    transactionId: row.transaction_id,
    correlationId: row.correlation_id,
    productId: row.product_id,
    stockId: row.stock_id,
    type: row.transaction_type,
    amount: row.amount,
    spoiled: row.spoiled,
    undone: row.undone,
    undoneAt: row.undone_timestamp,
    locationId: row.location_id,
    userId: row.user_id,
    createdAt: row.row_created_timestamp,
    dueDate: row.best_before_date,
    price: row.price,
  })),
);

export const stockLogSchema = v.array(stockLogEntrySchema);

export const externalProductSchema = v.pipe(
  v.nullable(
    v.object({
      name: v.string(),
      __barcode: v.string(),
      location_id: v.optional(nullableId, null),
      qu_id_purchase: v.optional(nullableId, null),
      qu_id_stock: v.optional(nullableId, null),
      __image_url: v.optional(v.nullable(v.string()), null),
    }),
  ),
  v.transform(
    (p): ExternalProduct | null =>
      p && {
        name: p.name,
        barcode: p.__barcode,
        locationId: p.location_id,
        quantityUnitPurchaseId: p.qu_id_purchase,
        quantityUnitStockId: p.qu_id_stock,
        imageUrl: p.__image_url,
      },
  ),
);

export const stockLocationsSchema = v.array(
  v.pipe(
    v.object({
      location_id: id,
      location_name: v.string(),
      amount: v.number(),
      location_is_freezer: flag,
    }),
    v.transform((row): StockAtLocation => ({
      locationId: row.location_id,
      locationName: row.location_name,
      amount: row.amount,
      isFreezer: row.location_is_freezer,
    })),
  ),
);
