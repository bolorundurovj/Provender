import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'pv-snackbar',
  template: `<span class="snackbar__message">{{ message() }}</span>
    @if (actionLabel(); as label) {
      <button type="button" class="snackbar__action" (click)="action.emit()">{{ label }}</button>
    }`,
  styleUrl: './snackbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pv-snackbar' },
})
export class SnackbarComponent {
  readonly message = input.required<string>();
  readonly actionLabel = input<string | null>(null);
  readonly action = output();
}
