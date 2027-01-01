import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';
import { PutAway } from './put-away';
import { type ShoppingListRow } from './shopping-list.store';

@Component({
  selector: 'pv-put-away-sheet',
  imports: [ButtonComponent],
  providers: [PutAway],
  template: `
    <section class="review" [class.android]="android" [attr.aria-busy]="flow.loading()">
      <header class="review__head">
        <h2>Add done items to stock</h2>
        <p>
          Each product is purchased with its default location, due date and last price. Notes
          without a product are removed from the list.
        </p>
      </header>
      @if (flow.loading()) {
        <p class="review__status" role="status">Loading the products from Grocy</p>
      } @else {
        <ul class="review__rows">
          @for (row of flow.rows(); track row.item.id) {
            <li>
              <span class="review__text">
                <span class="review__name">{{ row.name }}</span>
                <span class="review__detail">{{ row.detail }}</span>
              </span>
              <span class="review__amount">{{ row.amount }}</span>
            </li>
          }
        </ul>
      }
      @if (flow.error()) {
        <p class="review__error" role="alert">{{ flow.error() }}</p>
      }
      <div class="review__actions">
        @if (android) {
          <button type="button" pvButton [disabled]="busy()" (click)="confirm()">
            {{ flow.cta() }}
          </button>
          <button type="button" pvButton="text" [disabled]="busy()" (click)="removeOnly()">
            Only remove them from the list
          </button>
        } @else {
          <button type="button" pvButton="text" [disabled]="busy()" (click)="removeOnly()">
            Only remove from list
          </button>
          <button type="button" pvButton [disabled]="busy()" (click)="confirm()">
            {{ flow.cta() }}
          </button>
        }
      </div>
    </section>
  `,
  styleUrl: './put-away-sheet.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PutAwaySheetComponent {
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly flow = inject(PutAway);
  private readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);

  constructor() {
    void this.flow.load(inject<readonly ShoppingListRow[]>(OVERLAY_DATA));
  }

  protected busy(): boolean {
    return this.flow.loading() || this.flow.saving();
  }

  protected async confirm(): Promise<void> {
    if (await this.flow.confirm()) this.handle.close(true);
  }

  protected async removeOnly(): Promise<void> {
    if (await this.flow.removeOnly()) this.handle.close(true);
  }
}
