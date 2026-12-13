import { inject } from '@angular/core';
import { type ResolveFn } from '@angular/router';
import { StockStore } from '../../core/stock/stock.store';

// The product name is the page title (Android app bar, web page header and browser tab).
export const productTitle: ResolveFn<string> = async (route) => {
  const productId = Number(route.paramMap.get('productId'));
  const stock = inject(StockStore);
  const details = stock.details().get(productId) ?? (await stock.loadProduct(productId));
  return details?.product.name ?? 'Product';
};
