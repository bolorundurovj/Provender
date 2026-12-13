import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ButtonComponent } from '../button/button.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from './overlay-ref';

export interface ConfirmOptions {
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  // False for a confirmation that is not destructive; it then uses the primary colour.
  readonly destructive?: boolean;
}

@Component({
  selector: 'pv-confirm-dialog',
  imports: [ButtonComponent],
  template: `<h2 class="confirm__title">{{ options.title }}</h2>
    <p class="confirm__body">{{ options.body }}</p>
    <div class="confirm__actions">
      <button type="button" pvButton="outlined" (click)="handle.close(false)">Cancel</button>
      <button
        type="button"
        pvButton
        [class.confirm__destructive]="options.destructive !== false"
        (click)="handle.close(true)"
      >
        {{ options.confirmLabel }}
      </button>
    </div>`,
  styleUrl: './confirm-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogComponent {
  protected readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);
  protected readonly options = inject<ConfirmOptions>(OVERLAY_DATA);
}
