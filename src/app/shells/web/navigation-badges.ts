import { HouseholdStore } from '../../core/household/household.store';
import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ShoppingCount } from '../../core/shopping/shopping-count';
import { StockStore } from '../../core/stock/stock.store';
import { ShellStore } from '../shell.store';

@Injectable({ providedIn: 'root' })
export class NavigationBadges {
  private readonly household = inject(HouseholdStore);
  private readonly shell = inject(ShellStore);
  private readonly stock = inject(StockStore);
  private readonly shopping = inject(ShoppingCount);

  readonly values = computed(() => {
    const { expired, overdue } = this.stock.counts();
    return {
      '/chores': { count: this.household.due().length, alert: true },
      '/tasks': { count: this.household.tasks().length, alert: false },
      '/stock': { count: expired + overdue, alert: true },
      '/shopping-list': { count: this.shopping.pending(), alert: false },
    };
  });

  constructor() {
    effect(() => {
      if (this.shell.connected()) {
        untracked(() => {
          void this.stock.refresh();
          void this.household.load('chores');
          void this.household.load('tasks');
        });
      } else {
        this.household.reset();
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
