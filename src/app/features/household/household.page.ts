import { Component, ChangeDetectionStrategy, inject, computed } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { HouseholdStore } from '../../core/household/household.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';

@Component({
  selector: 'pv-household',
  imports: [ButtonComponent],
  templateUrl: './household.page.html',
  styleUrl: './household.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseholdPage {
  protected readonly store = inject(HouseholdStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly path = inject(ActivatedRoute).snapshot.routeConfig?.path;
  protected readonly kind =
    this.path === 'chores' || this.path === 'tasks' ? this.path : 'batteries';
  private readonly scanned = Number(inject(ActivatedRoute).snapshot.queryParams['scan']);
  protected readonly rows = computed(() => {
    const all = this.store[this.kind]();
    return this.scanned ? all.filter((row) => row.id === this.scanned) : all;
  });
  constructor() {
    void this.store.load(this.kind);
  }
}
