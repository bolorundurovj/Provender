import { ChangeDetectionStrategy, Component, computed, inject, type OnInit } from '@angular/core';
import { type ProductSave } from '../../core/products/product-save';
import { ButtonComponent } from '../button/button.component';
import { IconComponent } from '../icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';

export type SaveResult = 'saved' | 'saved-without-purchase';

export interface SavingDialogData {
  readonly save: ProductSave;
}

const NO_ANSWER = new Set(['Network', 'Timeout', 'Cancelled']);

function reason(error: string | null): string {
  return error === null || NO_ANSWER.has(error) ? 'the server did not respond' : error;
}

// Android board a-saving: each Grocy call as a step; only failed steps run again (R-PF-2).
@Component({
  selector: 'pv-saving-dialog',
  imports: [ButtonComponent, IconComponent],
  template: `<h2 class="saving__title">
      {{ purchaseFailed() ? 'Purchase not saved' : 'Saving to Grocy' }}
    </h2>
    <ol class="saving__steps">
      @for (step of steps(); track step.name) {
        <li class="saving__step" [attr.data-status]="step.status">
          <span class="saving__mark" aria-hidden="true">
            @switch (step.status) {
              @case ('done') {
                <pv-icon name="check" size="small" />
              }
              @case ('failed') {
                !
              }
              @case ('running') {
                <span class="saving__spinner"></span>
              }
            }
          </span>
          <span class="saving__text">
            <span class="saving__label">{{ step.name }}</span>
            @if (step.detail; as detail) {
              <span class="saving__detail">{{ detail }}</span>
            }
          </span>
          <span class="visually-hidden">{{ statusText[step.status] }}</span>
        </li>
      }
    </ol>
    @if (failed(); as step) {
      <div class="saving__error" role="alert">
        @if (purchaseFailed()) {
          {{ savedText() }} Only the purchase failed ({{ reason(step.error) }}), so nothing needs to
          be entered again.
        } @else {
          “{{ step.name }}” failed: {{ reason(step.error) }}
        }
      </div>
      <div class="saving__actions">
        @if (purchaseFailed()) {
          <button type="button" pvButton="text" (click)="handle.close('saved-without-purchase')">
            Purchase later
          </button>
          <button type="button" pvButton (click)="run()">Retry purchase</button>
        } @else {
          <button type="button" pvButton="text" (click)="handle.close()">Close</button>
          <button type="button" pvButton (click)="run()">Retry</button>
        }
      </div>
    }`,
  styleUrl: './saving-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavingDialogComponent implements OnInit {
  protected readonly handle = inject<OverlayHandle<SaveResult>>(OVERLAY_HANDLE);
  private readonly data = inject<SavingDialogData>(OVERLAY_DATA);
  protected readonly steps = this.data.save.workflow.steps;
  protected readonly failed = this.data.save.workflow.failedStep;
  protected readonly purchaseFailed = computed(() => {
    const purchase = this.data.save.purchaseStep;
    return purchase !== null && this.failed()?.name === purchase;
  });
  protected readonly savedText = computed(() =>
    this.steps().some((step) => /^(Add|Move) barcode/.test(step.name))
      ? 'The product and barcode were saved.'
      : 'The product was saved.',
  );
  protected readonly reason = reason;
  protected readonly statusText: Readonly<Record<string, string>> = {
    waiting: 'waiting',
    running: 'in progress',
    done: 'done',
    failed: 'failed',
  };

  ngOnInit(): void {
    void this.run();
  }

  protected async run(): Promise<void> {
    const outcome = await this.data.save.workflow.run();
    if (outcome.status === 'done') {
      this.handle.close('saved');
    }
  }
}
