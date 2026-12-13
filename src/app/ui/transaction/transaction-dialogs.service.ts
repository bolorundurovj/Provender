import { Injectable, inject } from '@angular/core';
import { NOTIFIER } from '../../core/notifications/notifier';
import { TransactionDrafts } from '../../core/transactions/transaction-drafts';
import { UI_PLATFORM } from '../../platform/platform';
import { OverlayService } from '../overlay/overlay.service';
import { ConsumeDialogComponent, type ConsumeDialogData } from './consume-dialog.component';
import { PurchaseDialogComponent } from './purchase-dialog.component';

// Opens the booking dialogs: full screen on Android, the right drawer on the web.
@Injectable({ providedIn: 'root' })
export class TransactionDialogs {
  private readonly drafts = inject(TransactionDrafts);
  private readonly overlays = inject(OverlayService);
  private readonly notifier = inject(NOTIFIER);
  private readonly android = inject(UI_PLATFORM) === 'android';

  async purchase(productId: number, trigger: HTMLElement | null = null): Promise<boolean> {
    const draft = await this.drafts.purchase(productId);
    if (!('defaults' in draft)) {
      const reason = ('message' in draft ? draft.message : null) ?? draft.kind;
      this.notifier.show({ message: `Purchase could not be opened: ${reason}` });
      return false;
    }
    const saved = await this.overlays.open<boolean>(PurchaseDialogComponent, {
      kind: this.android ? 'fullscreen' : 'drawer',
      label: draft.title,
      data: draft,
      trigger,
    }).closed;
    return saved === true;
  }

  consume(productId: number, trigger: HTMLElement | null = null): Promise<boolean> {
    return this.openConsume('consume', productId, trigger);
  }

  open(productId: number, trigger: HTMLElement | null = null): Promise<boolean> {
    return this.openConsume('open', productId, trigger);
  }

  private async openConsume(
    kind: 'consume' | 'open',
    productId: number,
    trigger: HTMLElement | null,
  ): Promise<boolean> {
    const draft = await this.drafts.consume(productId, kind);
    if (!('defaults' in draft)) {
      const reason = ('message' in draft ? draft.message : null) ?? draft.kind;
      const name = kind === 'consume' ? 'Consume' : 'Mark as opened';
      this.notifier.show({ message: `${name} could not be opened: ${reason}` });
      return false;
    }
    const saved = await this.overlays.open<boolean, ConsumeDialogData>(ConsumeDialogComponent, {
      kind: this.android ? 'fullscreen' : 'drawer',
      label: draft.title,
      data: { draft },
      trigger,
    }).closed;
    return saved === true;
  }
}
