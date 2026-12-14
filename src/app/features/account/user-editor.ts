import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OVERLAY_HANDLE, OVERLAY_DATA } from '../../ui/overlay/overlay-ref';
import type { UsersStore, UserEdit } from './users.store';
@Component({
  selector: 'pv-user-editor',
  imports: [FormsModule, ButtonComponent, IconComponent],
  templateUrl: './user-editor.html',
  styleUrls: ['./account.scss', './user-editor.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserEditor {
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly handle = inject(OVERLAY_HANDLE);
  protected readonly edit = inject(OVERLAY_DATA) as UserEdit & { store: UsersStore };
  protected readonly store = this.edit.store;
  protected readonly original = this.edit.original;
  protected readonly self = this.original?.id === this.store.session.user()?.id;
  protected readonly first = signal(this.original?.first ?? '');
  protected readonly last = signal(this.original?.last ?? '');
  protected readonly username = signal(this.original?.username ?? '');
  protected readonly password = signal('');
  protected readonly selected = signal(
    this.original?.grants ??
      this.store
        .options()
        .slice(0, 4)
        .map((x) => x.id),
  );
  protected toggle(id: number): void {
    this.selected.update((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }
  protected async submit(): Promise<void> {
    const saved = await this.store.save(
      this.edit,
      { username: this.username(), first: this.first(), last: this.last() },
      this.password(),
      this.selected(),
    );
    if (saved) {
      this.password.set('');
      this.handle.close();
    }
  }
}
