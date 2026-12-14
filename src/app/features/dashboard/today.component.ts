import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';

@Component({
  selector: 'pv-today',
  imports: [RouterLink, ButtonComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.current().length) {
      <section [class.android]="android">
        <header>
          <h2>Meal plan · Today</h2>
          <a pvButton="text" routerLink="/meal-plan">Week</a>
        </header>
        @for (e of store.current(); track e.id) {
          <article>
            <pv-icon name="recipes" />
            <div>
              <small>{{ store.section(e) }}</small>
              @if (e.recipe_id) {
                <a [routerLink]="['/recipes', e.recipe_id]">{{ store.name(e) }}</a>
              } @else {
                {{ store.name(e) }}
              }
              @if (store.shadow(e); as key) {
                @if (store.statuses().get(key); as status) {
                  <small [class.ready]="status.need_fulfilled" class="status">{{
                    status.need_fulfilled ? '✓ Enough in stock' : '⚠ Not enough in stock'
                  }}</small>
                }
              }
            </div>
            @if (e.recipe_id) {
              @if (store.shadow(e); as key) {
                <footer>
                  <button
                    type="button"
                    [pvButton]="android ? 'filled' : 'outlined'"
                    [disabled]="store.busy() || !store.statuses().get(key)?.need_fulfilled"
                    (click)="store.cook(key)"
                  >
                    Consume ingredients
                  </button>
                  @if (android) {
                    <a pvButton="text" [routerLink]="['/recipes', e.recipe_id]">View recipe</a>
                  }
                </footer>
              }
            }
          </article>
        }
      </section>
    }
  `,
  styleUrl: './today.component.scss',
})
export class TodayComponent {
  protected readonly store = inject(MealPlanStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  constructor() {
    void this.store.start();
  }
}
