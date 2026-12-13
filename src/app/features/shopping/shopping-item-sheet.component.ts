import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TransactionDialogs } from '../../ui/transaction/transaction-dialogs.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';
import { type ShoppingListRow, ShoppingListStore } from './shopping-list.store';

@Component({
  selector: 'pv-shopping-item-sheet',
  imports: [ButtonComponent, IconComponent],
  template: `
    <section class="item-sheet">
      <header class="item-sheet__head">
        <h2>{{ item.productName ?? item.note }}</h2>
        <button type="button" class="item-sheet__close" aria-label="Close" (click)="handle.close()">
          <pv-icon name="close" />
        </button>
      </header>
      @if (item.productName) {
        <label class="item-sheet__label" for="shopping-amount">Amount</label>
        <div class="item-sheet__stepper">
          <button type="button" aria-label="Decrease amount" (click)="adjust(-1)">−</button>
          <input
            id="shopping-amount"
            type="number"
            min="0.01"
            step="1"
            [value]="amount()"
            (input)="setAmount($event)"
          />
          <button type="button" aria-label="Increase amount" (click)="adjust(1)">+</button>
        </div>
      }
      <label class="item-sheet__label" for="shopping-note">Note</label>
      <textarea id="shopping-note" rows="3" [value]="note()" (input)="setNote($event)"></textarea>
      @if (error()) {
        <p class="item-sheet__error" role="alert">{{ error() }}</p>
      }
      <div class="item-sheet__actions">
        @if (item.productId !== null) {
          <button type="button" pvButton="filled" (click)="purchase()">Purchase now</button>
          <button type="button" pvButton="outlined" (click)="details()">Product details</button>
        }
        <button type="button" pvButton="text" class="item-sheet__remove" (click)="remove()">
          Remove from list
        </button>
      </div>
      <button
        type="button"
        pvButton="filled"
        class="item-sheet__save"
        [disabled]="saving()"
        (click)="save()"
      >
        Save
      </button>
    </section>
  `,
  styleUrl: './shopping-item-sheet.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShoppingItemSheetComponent {
  protected readonly item = inject<ShoppingListRow>(OVERLAY_DATA);
  protected readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);
  private readonly store = inject(ShoppingListStore);
  private readonly transactions = inject(TransactionDialogs);
  private readonly router = inject(Router);
  protected readonly amount = signal(this.item.amount);
  protected readonly note = signal(this.item.note ?? '');
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected setAmount(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.amount.set(Number(event.target.value));
  }

  protected setNote(event: Event): void {
    if (event.target instanceof HTMLTextAreaElement) this.note.set(event.target.value);
  }

  protected adjust(delta: number): void {
    this.amount.update((amount) => Math.max(0.01, amount + delta));
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    const saved = await this.store.updateItem(this.item, this.amount(), this.note());
    this.saving.set(false);
    if (saved) this.handle.close(true);
    else this.error.set(this.store.error()?.kind ?? 'Could not save this item.');
  }

  protected async remove(): Promise<void> {
    const removed = await this.store.removeItem(this.item.id);
    if (removed) this.handle.close(true);
    else this.error.set(this.store.error()?.kind ?? 'Could not remove this item.');
  }

  protected async purchase(): Promise<void> {
    if (this.item.productId === null) return;
    const saved = await this.transactions.purchase(this.item.productId);
    if (saved) this.handle.close(true);
  }

  protected async details(): Promise<void> {
    if (this.item.productId === null) return;
    await this.router.navigate(['/stock', this.item.productId]);
    this.handle.close(true);
  }
}
