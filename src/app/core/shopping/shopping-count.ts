import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import {
  DEFAULT_SHOPPING_LIST,
  shoppingListItems,
  type ShoppingListItem,
} from '../../api/grocy/shopping-list';

@Injectable({ providedIn: 'root' })
export class ShoppingCount {
  private readonly api = inject(Api);
  private readonly state = signal(0);
  private revision = 0;
  readonly pending = this.state.asReadonly();
  readonly changed = signal(0);

  accept(rows: readonly ShoppingListItem[]): void {
    this.revision++;
    this.state.set(rows.filter((row) => row.listId === DEFAULT_SHOPPING_LIST && !row.done).length);
  }

  async refresh(): Promise<void> {
    const revision = ++this.revision;
    const result = await this.api.request(shoppingListItems());
    if (result.ok && revision === this.revision) this.accept(result.value);
  }
}
