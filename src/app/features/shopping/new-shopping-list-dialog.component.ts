import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ButtonComponent } from '../../ui/button/button.component';
import { OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';
import { ShoppingListStore } from './shopping-list.store';

@Component({
  selector: 'pv-new-shopping-list-dialog',
  imports: [ButtonComponent],
  template: `
    <form class="new-list" (submit)="create($event)">
      <h2>New shopping list</h2>
      <p>Items can then be added to it.</p>
      <label for="new-shopping-list-name">Name</label>
      <input
        id="new-shopping-list-name"
        type="text"
        autocomplete="off"
        placeholder="e.g. Hardware store"
        [value]="name()"
        (input)="setName($event)"
      />
      @if (error()) {
        <p class="new-list__error" role="alert">{{ error() }}</p>
      }
      <footer>
        <button type="button" pvButton="outlined" (click)="handle.close(false)">Cancel</button>
        <button type="submit" pvButton [disabled]="name().trim() === '' || saving()">Create</button>
      </footer>
    </form>
  `,
  styleUrl: './new-shopping-list-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewShoppingListDialogComponent {
  protected readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);
  private readonly store = inject(ShoppingListStore);
  protected readonly name = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected setName(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.name.set(event.target.value);
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving() || this.name().trim() === '') return;
    this.saving.set(true);
    const created = await this.store.createList(this.name());
    this.saving.set(false);
    if (created) this.handle.close(true);
    else this.error.set(this.store.error()?.kind ?? 'Could not create this list.');
  }
}
