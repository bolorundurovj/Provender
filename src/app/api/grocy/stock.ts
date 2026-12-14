import { type ApiRequest } from '../core/api-client';
import {
  type ExternalProduct,
  type ProductDetails,
  type StockAtLocation,
  type StockEntry,
  type StockItem,
  type StockLogEntry,
  type VolatileStock,
} from './stock.models';
import {
  externalProductSchema,
  productDetailsSchema,
  stockEntriesSchema,
  stockLocationsSchema,
  stockLogSchema,
  stockSchema,
  volatileStockSchema,
} from './stock.schemas';

export const DEFAULT_STOCK_LOG_PAGE_SIZE = 50;

export function getStock(): ApiRequest<readonly StockItem[]> {
  return { service: 'grocy', method: 'GET', path: 'stock', schema: stockSchema };
}

export function getVolatileStock(dueSoonDays: number): ApiRequest<VolatileStock> {
  return {
    service: 'grocy',
    method: 'GET',
    path: 'stock/volatile',
    query: { due_soon_days: dueSoonDays },
    schema: volatileStockSchema,
  };
}

export function getProductDetails(productId: number): ApiRequest<ProductDetails> {
  return {
    service: 'grocy',
    method: 'GET',
    path: `stock/products/${String(productId)}`,
    schema: productDetailsSchema,
  };
}

export function getLocationEntries(locationId: number): ApiRequest<readonly StockEntry[]> {
  return {
    service: 'grocy',
    method: 'GET',
    path: 'stock/locations/' + String(locationId) + '/entries',
    schema: stockEntriesSchema,
  };
}

export function getProductEntries(productId: number): ApiRequest<readonly StockEntry[]> {
  return {
    service: 'grocy',
    method: 'GET',
    path: `stock/products/${String(productId)}/entries`,
    schema: stockEntriesSchema,
  };
}

export function getProductLocations(productId: number): ApiRequest<readonly StockAtLocation[]> {
  return {
    service: 'grocy',
    method: 'GET',
    path: `stock/products/${String(productId)}/locations`,
    schema: stockLocationsSchema,
  };
}

export function getProductByBarcode(barcode: string): ApiRequest<ProductDetails> {
  return {
    service: 'grocy',
    method: 'GET',
    path: `stock/products/by-barcode/${encodeURIComponent(barcode)}`,
    schema: productDetailsSchema,
  };
}

export function lookupExternalBarcode(barcode: string): ApiRequest<ExternalProduct | null> {
  return {
    service: 'grocy',
    method: 'GET',
    path: `stock/barcodes/external-lookup/${encodeURIComponent(barcode)}`,
    schema: externalProductSchema,
  };
}

export interface StockLogQuery {
  readonly productId?: number;
  readonly limit?: number;
  readonly offset?: number;
}

export function getStockLog(query: StockLogQuery = {}): ApiRequest<readonly StockLogEntry[]> {
  return {
    service: 'grocy',
    method: 'GET',
    path: 'objects/stock_log',
    query: {
      order: 'id:desc',
      limit: query.limit ?? DEFAULT_STOCK_LOG_PAGE_SIZE,
      offset: query.offset ?? 0,
      ...(query.productId === undefined
        ? {}
        : { 'query[]': [`product_id=${String(query.productId)}`] }),
    },
    schema: stockLogSchema,
  };
}
