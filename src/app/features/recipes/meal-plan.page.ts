import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import type { Meal } from '../../api/grocy/recipes';
import { RouterLink } from '@angular/router';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { MealDialog } from './meal-dialog';
import { fulfillmentLabel } from './fulfillment';

interface MealGroup {
  id: number | null;
  name: string;
  meals: Meal[];
}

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
  protected readonly selected = linkedSignal(() => {
    const days = this.store.days();
    return days.includes(this.store.today) ? this.store.today : String(days[0]);
  });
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
  protected weekday(day: string): string {
    return new Date(day + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' });
  }
  protected dayOfMonth(day: string): number {
    return new Date(day + 'T12:00').getDate();
  }
  protected planned(count: number): string {
    return count ? ', ' + String(count) + (count === 1 ? ' meal' : ' meals') : '';
  }
  protected servings(count: number | null): string {
    return String(count ?? 1) + (count === 1 ? ' serving' : ' servings');
  }
  protected weekCaption(): string {
    const count = this.store.week().length;
    if (!count) return 'No meals planned this week';
    return String(count) + (count === 1 ? ' meal' : ' meals') + ' planned this week';
  }
  protected groups(day: string): MealGroup[] {
    const meals = this.store.onDay(day);
    const named = this.store.sections().filter((s) => s.name);
    const groups: MealGroup[] = named.map((s) => ({
      id: s.id,
      name: s.name ?? '',
      meals: meals.filter((m) => m.section_id === s.id),
    }));
    const rest = meals.filter((m) => !named.some((s) => s.id === m.section_id));
    if (rest.length || !named.length)
      groups.push({ id: null, name: named.length ? 'Other' : 'Meals', meals: rest });
    return groups;
  }
  protected add(day: string, sectionId: number | null = null): void {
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
      data: { day, label, store: this.store, ...(sectionId === null ? {} : { sectionId }) },
    });
  }
}
