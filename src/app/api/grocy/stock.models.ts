export type DueType = 'bestBefore' | 'expiration';

export interface ProductSummary {
  readonly id: number;
  readonly name: string;
  readonly productGroupId: number | null;
  readonly locationId: number;
  readonly shoppingLocationId: number | null;
  readonly quantityUnitStockId: number;
  readonly quantityUnitPurchaseId: number;
  readonly minStockAmount: number;
  readonly dueType: DueType;
  readonly defaultDueDays: number;
  readonly defaultDueDaysAfterOpen: number;
  readonly quickConsumeAmount: number;
  readonly quickOpenAmount: number;
  readonly pictureFileName: string | null;
  readonly active: boolean;
}

export interface StockItem {
  readonly productId: number;
  readonly product: ProductSummary;
  readonly amount: number;
  readonly amountOpened: number;
  readonly amountAggregated: number;
  readonly value: number;
  readonly nextDueDate: string | null;
}

export interface MissingProduct {
  readonly productId: number;
  readonly name: string;
  readonly amountMissing: number;
  readonly partlyInStock: boolean;
}

export interface VolatileStock {
  readonly dueSoon: readonly StockItem[];
  readonly overdue: readonly StockItem[];
  readonly expired: readonly StockItem[];
  readonly belowMin: readonly MissingProduct[];
}

export interface QuantityUnit {
  readonly id: number;
  readonly name: string;
  readonly namePlural: string | null;
}

export interface ProductDetails {
  readonly product: ProductSummary;
  readonly barcodes: readonly string[];
  readonly stockAmount: number;
  readonly stockAmountOpened: number;
  readonly stockValue: number;
  readonly quantityUnitStock: QuantityUnit;
  readonly quantityUnitPurchase: QuantityUnit;
  readonly lastPrice: number | null;
  readonly lastShoppingLocationId: number | null;
  readonly defaultShoppingLocationId: number | null;
  readonly nextDueDate: string | null;
  readonly lastPurchased: string | null;
  readonly lastUsed: string | null;
  readonly locationName: string | null;
}

export interface StockEntry {
  readonly id: number;
  readonly stockId: string;
  readonly productId: number;
  readonly amount: number;
  readonly open: boolean;
  readonly openedDate: string | null;
  readonly dueDate: string | null;
  readonly purchasedDate: string | null;
  readonly locationId: number | null;
  readonly shoppingLocationId: number | null;
  readonly price: number | null;
  readonly note: string | null;
}

export type StockTransactionType =
  | 'purchase'
  | 'consume'
  | 'inventory-correction'
  | 'product-opened'
  | 'transfer_from'
  | 'transfer_to'
  | 'stock-edit-old'
  | 'stock-edit-new'
  | 'self-production';

export interface StockLogEntry {
  readonly id: number;
  readonly transactionId: string;
  readonly correlationId: string | null;
  readonly productId: number;
  readonly stockId: string;
  readonly type: StockTransactionType;
  readonly amount: number;
  readonly spoiled: boolean;
  readonly undone: boolean;
  readonly undoneAt: string | null;
  readonly locationId: number | null;
  readonly userId: number;
  readonly createdAt: string;
  readonly dueDate: string | null;
  readonly price: number | null;
}

export interface ExternalProduct {
  readonly name: string;
  readonly barcode: string;
  readonly locationId: number | null;
  readonly quantityUnitPurchaseId: number | null;
  readonly quantityUnitStockId: number | null;
  readonly imageUrl: string | null;
}

export interface StockAtLocation {
  readonly locationId: number;
  readonly locationName: string;
  readonly amount: number;
  readonly isFreezer: boolean;
}

export const NEVER_DUE_DATE = '2999-12-31';
