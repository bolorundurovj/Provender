import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HouseholdStore } from '../../core/household/household.store';
import { ButtonComponent } from '../../ui/button/button.component';
import { UI_PLATFORM } from '../../platform/platform';

@Component({
  selector: 'pv-chores-due',
  imports: [ButtonComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` @if (store.due().length) {
    <section [class.android]="android">
      <header>
        <h2>Chores due</h2>
        <a pvButton="text" routerLink="/chores">All chores</a>
      </header>
      @for (row of store.due(); track row.id) {
        <div>
          <span
            >{{ row.name
            }}<small [class.late]="row.overdue">{{ row.when }} · {{ row.who }}</small></span
          ><button
            type="button"
            pvButton="outlined"
            [disabled]="store.busy() || store.loading().chores"
            (click)="store.track('chores', row)"
          >
            Track
          </button>
        </div>
      }
    </section>
  }`,
  styleUrl: './chores-due.component.scss',
})
export class ChoresDueComponent {
  protected readonly store = inject(HouseholdStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  constructor() {
    void this.store.load('chores');
  }
}
