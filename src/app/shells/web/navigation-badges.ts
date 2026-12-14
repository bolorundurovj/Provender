import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ShoppingCount } from '../../core/shopping/shopping-count';
import { StockStore } from '../../core/stock/stock.store';
import { ShellStore } from '../shell.store';

@Injectable({ providedIn: 'root' })
export class NavigationBadges {
  private readonly shell = inject(ShellStore);
  private readonly stock = inject(StockStore);
  private readonly shopping = inject(ShoppingCount);

  readonly values = computed(() => {
    const { expired, overdue } = this.stock.counts();
    return {
      '/stock': { count: expired + overdue, alert: true },
      '/shopping-list': { count: this.shopping.pending(), alert: false },
    };
  });

  constructor() {
    effect(() => {
      if (this.shell.connected()) {
        untracked(() => void this.stock.refresh());
      }
    });
    effect(() => {
      this.shopping.changed();
      if (this.shell.connected()) {
        untracked(() => void this.shopping.refresh());
      } else {
        this.shopping.accept([]);
      }
    });
  }
}
