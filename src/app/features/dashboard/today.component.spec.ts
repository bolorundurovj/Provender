import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import * as v from 'valibot';
import { allFulfillment, meals, type Meal } from '../../api/grocy/recipes';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { UI_PLATFORM } from '../../platform/platform';
import { TodayComponent } from './today.component';
import catalog from '../../../../test/fixtures/grocy/4.7.1/meal-check.json';
import plan from '../../../../test/fixtures/grocy/4.7.1/meal-today.json';
import notes from '../../../../test/fixtures/grocy/4.7.1/meal-with-note.json';

for (const platform of ['web', 'android']) {
  it(
    'only cooks the available planned serving and links to the original recipe on ' + platform,
    () => {
      const cook = vi.fn();
      const entries = v.parse(v.array(meals.schema), plan.response.body);
      const note = v.parse(meals.schema, notes.response.body.at(-1));
      const statuses = new Map(
        v.parse(allFulfillment().schema, catalog.response.body).map((row) => [row.recipe_id, row]),
      );
      const store = {
        start: vi.fn(),
        current: () => [...entries, note],
        section: () => '',
        name: (e: Meal) => e.note ?? 'Peas on toast',
        busy: () => false,
        cook,
        shadow: (e: Meal) => (e.recipe_id ? (e.id === 1 ? -8 : -27) : undefined),
        statuses: () => statuses,
      };
      TestBed.configureTestingModule({
        providers: [
          { provide: MealPlanStore, useValue: store },
          provideRouter([]),
          { provide: UI_PLATFORM, useValue: platform },
        ],
      });

      const fixture = TestBed.createComponent(TodayComponent);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.textContent).toContain('Lunch out');
      expect(root.querySelector('article a')?.getAttribute('href')).toBe('/recipes/1');
      const buttons = root.querySelectorAll<HTMLButtonElement>('button');
      expect(buttons).toHaveLength(2);
      expect(buttons[0]?.disabled).toBe(true);
      buttons[1]?.click();
      expect(cook).toHaveBeenCalledWith(-27);
      expect(root.textContent.includes('View recipe')).toBe(platform === 'android');
    },
  );
}
