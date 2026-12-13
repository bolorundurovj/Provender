import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { type StockItem } from '../../api/grocy/stock.models';
import { ShoppingListActions } from '../shopping/shopping-list-actions';
import { formatAmount } from './format';
import { OFFLINE_REASON, QuickActions } from './quick-actions';
import { StockStore } from './stock.store';

export type ProductActionKind =
  | 'consumeOne'
  | 'consumeAll'
  | 'openOne'
  | 'purchase'
  | 'consume'
  | 'transfer'
  | 'inventory'
  | 'addToList'
  | 'details'
  | 'edit';

export interface ProductActionView {
  readonly kind: ProductActionKind;
  readonly label: string;
  readonly disabledReason: string | null;
  readonly run: () => void;
}

export interface ProductActionsModel {
  readonly productId: number;
  readonly name: string;
  readonly summary: string;
  readonly actions: readonly ProductActionView[];
}

// Grocy's product actions for one product, wherever the product is listed (R-STK-3). The ui layer
// adds the entries that open a dialog (Purchase, Consume, Transfer, Inventory, Edit product).
@Injectable({ providedIn: 'root' })
export class ProductActions {
  private readonly quick = inject(QuickActions);
  private readonly list = inject(ShoppingListActions);
  private readonly stock = inject(StockStore);
  private readonly router = inject(Router);

  model(item: StockItem): ProductActionsModel {
    const unit = this.stock.units().get(item.product.quantityUnitStockId);
    const consume = this.quick.consumeAvailability(item);
    const open = this.quick.openAvailability(item);
    const one = formatAmount(item.product.quickConsumeAmount, unit);
    const opened = formatAmount(item.product.quickOpenAmount, unit);
    const location = this.stock.locations().get(item.product.locationId);
    const amount = formatAmount(item.amount, unit);
    return {
      productId: item.productId,
      name: item.product.name,
      summary: location ? `${amount} · ${location}` : amount,
      actions: [
        {
          kind: 'consumeOne',
          label: `Consume ${one}`,
          disabledReason: consume.enabled ? null : consume.reason,
          run: () => void this.quick.consumeOne(item),
        },
        {
          kind: 'consumeAll',
          label: 'Consume all',
          disabledReason: consume.enabled ? null : consume.reason,
          run: () => void this.quick.consumeAll(item),
        },
        {
          kind: 'openOne',
          label: `Mark ${opened} as opened`,
          disabledReason: open.enabled ? null : open.reason,
          run: () => void this.quick.openOne(item),
        },
        {
          kind: 'addToList',
          label: 'Add to shopping list',
          disabledReason: this.list.available ? null : OFFLINE_REASON,
          run: () =>
            void this.list.addWithUndo({
              productId: item.productId,
              amount: 1,
              label: `${formatAmount(1, unit)} of ${item.product.name}`,
            }),
        },
        {
          kind: 'details',
          label: 'Product details',
          disabledReason: null,
          run: () => void this.router.navigate(['/stock', item.productId]),
        },
      ],
    };
  }
}
