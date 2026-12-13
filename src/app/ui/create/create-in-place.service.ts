import { Injectable, inject } from '@angular/core';
import { NOTIFIER } from '../../core/notifications/notifier';
import { UI_PLATFORM } from '../../platform/platform';
import { OverlayService } from '../overlay/overlay.service';
import { type CreateAdapter, type CreatedItem } from './create-adapter';
import { CreateDialogComponent, type CreateDialogData } from './create-dialog.component';
import { type SelectorData, type SelectorResult, SelectorComponent } from './selector.component';

// Create a missing related item without leaving the form. The caller puts the returned id into
// its own form control, so the rest of the form is never touched.
@Injectable({ providedIn: 'root' })
export class CreateInPlace {
  private readonly overlays = inject(OverlayService);
  private readonly notifier = inject(NOTIFIER);
  private readonly android = inject(UI_PLATFORM) === 'android';

  async create(
    adapter: CreateAdapter,
    trigger: HTMLElement | null = null,
  ): Promise<CreatedItem | null> {
    const created = await this.overlays.open<CreatedItem, CreateDialogData>(CreateDialogComponent, {
      kind: 'dialog',
      label: adapter.title,
      data: { adapter },
      trigger,
    }).closed;
    if (!created) {
      return null;
    }
    this.announce(adapter, created);
    return created;
  }

  async select(
    data: SelectorData,
    trigger: HTMLElement | null = null,
  ): Promise<SelectorResult | null> {
    const result = await this.overlays.open<SelectorResult, SelectorData>(SelectorComponent, {
      kind: this.android ? 'sheet' : 'dialog',
      label: data.title,
      data,
      trigger,
    }).closed;
    if (!result) {
      return null;
    }
    if (result.created && data.adapter) {
      this.announce(data.adapter, result);
    }
    return result;
  }

  private announce(adapter: CreateAdapter, item: CreatedItem): void {
    this.notifier.show({ message: `${adapter.noun} “${item.name}” created and selected` });
  }
}
