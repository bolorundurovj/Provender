import { inject } from '@angular/core';
import { type ResolveFn } from '@angular/router';
import { StockStore } from '../../core/stock/stock.store';

export const locationTitle: ResolveFn<string> = async (route) => {
  const locationId = Number(route.paramMap.get('locationId'));
  if (!Number.isSafeInteger(locationId) || locationId <= 0) return 'Location';
  const stock = inject(StockStore);
  await stock.refresh();
  return stock.locations().get(locationId) ?? 'Location';
};
