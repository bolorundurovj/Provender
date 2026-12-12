import { Injectable, inject } from '@angular/core';
import { type ConfirmOptions, ConfirmDialogComponent } from './confirm-dialog.component';
import { OverlayService } from './overlay.service';

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly overlays = inject(OverlayService);

  async confirm(options: ConfirmOptions): Promise<boolean> {
    const handle = this.overlays.open<boolean, ConfirmOptions>(ConfirmDialogComponent, {
      kind: 'dialog',
      role: 'alertdialog',
      label: options.title,
      data: options,
    });
    return (await handle.closed) ?? false;
  }
}
