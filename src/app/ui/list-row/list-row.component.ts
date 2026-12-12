import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'pv-list-row',
  template: `<button type="button" class="list-row__main" (click)="activate.emit()">
      <ng-content select="[pvLeading]" />
      <span class="list-row__text">
        <span class="list-row__title">{{ title() }}</span>
        @if (supporting(); as text) {
          <span class="list-row__supporting">{{ text }}</span>
        }
        <ng-content select="pv-status-chip" />
      </span>
    </button>
    <span class="list-row__trailing"><ng-content select="[pvTrailing]" /></span>`,
  styleUrl: './list-row.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pv-list-row' },
})
export class ListRowComponent {
  readonly title = input.required<string>();
  readonly supporting = input<string | null>(null);
  readonly activate = output();
}
