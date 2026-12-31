import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { MealDialog } from './meal-dialog';
import { fulfillmentLabel } from './fulfillment';

@Component({
  selector: 'pv-meal-plan',
  imports: [ButtonComponent, IconComponent, RouterLink],
  providers: [MealPlanStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './meal-plan.page.html',
  styleUrl: './meal-plan.page.scss',
})
export class MealPlanPage {
  protected readonly store = inject(MealPlanStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly overlays = inject(OverlayService);
  protected readonly label = fulfillmentLabel;
  constructor() {
    void this.store.start();
  }
  protected change(offset: number): void {
    this.store.offset.update((value) => value + offset);
  }
  protected title(): string {
    const days = this.store.days();
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).formatRange(new Date(String(days[0]) + 'T12:00'), new Date(String(days[6]) + 'T12:00'));
  }
  protected date(day: string): string {
    return new Date(day + 'T12:00').toLocaleDateString('en-GB', {
      weekday: this.android ? 'long' : 'short',
      day: 'numeric',
      month: this.android ? 'long' : 'short',
    });
  }
  protected add(day: string): void {
    const label =
      'Add to ' +
      new Date(day + 'T12:00').toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
    this.overlays.open(MealDialog, {
      kind: this.android ? 'sheet' : 'dialog',
      dialogLayout: 'editor',
      label,
      data: { day, label, store: this.store },
    });
  }
}
