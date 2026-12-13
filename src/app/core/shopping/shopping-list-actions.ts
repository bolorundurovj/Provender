import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type ApiError, type ApiResult } from '../../api/core/api-error';
import {
  addProductToShoppingList,
  removeProductFromShoppingList,
} from '../../api/grocy/shopping-list';
import { Connectivity } from '../connectivity/connectivity.service';
import { NOTIFIER } from '../notifications/notifier';

export function errorReason(error: ApiError): string {
  return ('message' in error ? error.message : null) ?? error.kind;
}

export interface ListProduct {
  readonly productId: number;
  readonly amount: number;
  readonly label: string;
}

@Injectable({ providedIn: 'root' })
export class ShoppingListActions {
  private readonly api = inject(Api);
  private readonly connectivity = inject(Connectivity);
  private readonly notifier = inject(NOTIFIER);

  get available(): boolean {
    return this.connectivity.online();
  }

  add(productId: number, amount: number): Promise<ApiResult<null>> {
    return this.api.request(addProductToShoppingList(productId, amount));
  }

  async remove(products: readonly ListProduct[]): Promise<boolean> {
    for (const product of products) {
      const result = await this.api.request(
        removeProductFromShoppingList(product.productId, product.amount),
      );
      if (!result.ok) {
        this.notifier.show({ message: `Undo failed: ${errorReason(result.error)}` });
        return false;
      }
    }
    return true;
  }

  // Adds one product and offers Undo; label reads like "1 Pot of Greek yoghurt".
  async addWithUndo(
    product: ListProduct,
    afterChange: () => void = () => undefined,
  ): Promise<boolean> {
    if (!this.available) {
      return false;
    }
    const result = await this.add(product.productId, product.amount);
    if (!result.ok) {
      this.notifier.show({
        message: `${product.label} was not added to the shopping list: ${errorReason(result.error)}`,
      });
      return false;
    }
    this.notifier.show({
      message: `Added ${product.label} to the shopping list`,
      undo: () => {
        void this.remove([product]).then(afterChange);
      },
    });
    afterChange();
    return true;
  }
}
