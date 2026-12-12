import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- an attribute selector keeps native button semantics
  selector: 'button[pvChip]',
  imports: [IconComponent],
  template: `@if (selected()) {
      <pv-icon name="check" size="small" />
    }
    <ng-content />
    @if (count() !== null) {
      <span class="chip__count">{{ count() }}</span>
    }`,
  styleUrl: './chip.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'pv-chip',
    type: 'button',
    '[attr.aria-pressed]': 'selected()',
    '[class.pv-chip--selected]': 'selected()',
  },
})
export class ChipComponent {
  readonly selected = input(false);
  readonly count = input<number | null>(null);
}
