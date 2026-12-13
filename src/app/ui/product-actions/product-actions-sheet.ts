import { ChangeDetectionStrategy, Component, Injectable, inject } from '@angular/core';
import {
  type ProductActionKind,
  type ProductActionView,
  type ProductActionsModel,
} from '../../core/stock/product-actions';
import { Connectivity } from '../../core/connectivity/connectivity.service';
import { OFFLINE_REASON } from '../../core/stock/quick-actions';
import { UI_PLATFORM } from '../../platform/platform';
import { IconComponent } from '../icon/icon.component';
import { type IconName } from '../icon/icons';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';
import { OverlayService } from '../overlay/overlay.service';
import { ProductFormDialogs } from '../product-form/product-form-dialogs.service';
import { TransactionDialogs } from '../transaction/transaction-dialogs.service';

const ICONS: Readonly<Record<ProductActionKind, IconName>> = {
  consumeOne: 'minus',
  consumeAll: 'consume',
  openOne: 'open',
  purchase: 'plus',
  consume: 'minus',
  transfer: 'transfer',
  inventory: 'inventory',
  addToList: 'cart',
  details: 'info',
  edit: 'edit',
};

// Web board ACTIONS dialog and Android board a-actions bottom sheet.
@Component({
  selector: 'pv-product-actions',
  imports: [IconComponent],
  template: `<div class="actions__head">
      <span class="actions__tile"><pv-icon name="stock" /></span>
      <span class="actions__text">
        <span class="actions__name">{{ model.name }}</span>
        <span class="actions__summary">{{ model.summary }}</span>
      </span>
    </div>
    <div class="actions__list">
      @for (action of model.actions; track action.kind) {
        <button
          type="button"
          class="actions__item"
          [disabled]="action.disabledReason !== null"
          [attr.aria-describedby]="action.disabledReason ? 'reason-' + action.kind : null"
          (click)="run(action)"
        >
          <pv-icon [name]="icons[action.kind]" size="small" />
          <span class="actions__label">
            {{ action.label }}
            @if (action.disabledReason; as reason) {
              <span class="actions__reason" [id]="'reason-' + action.kind">{{ reason }}</span>
            }
          </span>
        </button>
      }
    </div>`,
  styleUrl: './product-actions-sheet.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductActionsComponent {
  protected readonly handle = inject<OverlayHandle>(OVERLAY_HANDLE);
  protected readonly model = inject<ProductActionsModel>(OVERLAY_DATA);
  protected readonly icons = ICONS;

  protected run(action: ProductActionView): void {
    this.handle.close();
    action.run();
  }
}

@Injectable({ providedIn: 'root' })
export class ProductActionsSheet {
  private readonly overlays = inject(OverlayService);
  private readonly android = inject(UI_PLATFORM) === 'android';
  private readonly dialogs = inject(TransactionDialogs);
  private readonly connectivity = inject(Connectivity);
  private readonly productForms = inject(ProductFormDialogs);

  // Adds the actions that open a booking dialog, which only the ui layer can show.
  open(model: ProductActionsModel, trigger: HTMLElement | null = null): OverlayHandle {
    const purchase: ProductActionView = {
      kind: 'purchase',
      label: 'Purchase',
      disabledReason: this.connectivity.online() ? null : OFFLINE_REASON,
      run: () => void this.dialogs.purchase(model.productId, trigger),
    };
    const consume: ProductActionView = {
      kind: 'consume',
      label: 'Consume',
      disabledReason:
        model.actions.find((action) => action.kind === 'consumeOne')?.disabledReason ?? null,
      run: () => void this.dialogs.consume(model.productId, trigger),
    };
    const at = model.actions.findIndex((action) => action.kind === 'addToList');
    const actions = [...model.actions];
    const transfer: ProductActionView = {
      kind: 'transfer',
      label: 'Transfer',
      disabledReason: consume.disabledReason,
      run: () => void this.dialogs.transfer(model.productId, trigger),
    };
    const inventory: ProductActionView = {
      kind: 'inventory',
      label: 'Inventory',
      disabledReason: purchase.disabledReason,
      run: () => void this.dialogs.inventory(model.productId, trigger),
    };
    const edit: ProductActionView = {
      kind: 'edit',
      label: 'Edit product',
      disabledReason: purchase.disabledReason,
      run: () => void this.productForms.edit(model.productId, trigger),
    };
    actions.splice(at < 0 ? actions.length : at, 0, purchase, consume, transfer, inventory);
    actions.push(edit);
    return this.overlays.open(ProductActionsComponent, {
      kind: this.android ? 'sheet' : 'dialog',
      label: `Actions for ${model.name}`,
      data: { ...model, actions },
      trigger,
    });
  }
}
