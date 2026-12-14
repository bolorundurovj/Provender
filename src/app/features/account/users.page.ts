import {
  Component,
  ChangeDetectionStrategy,
  inject,
  viewChild,
  DestroyRef,
  effect,
  type TemplateRef,
} from '@angular/core';
import { UI_PLATFORM } from '../../platform/platform';
import { PageActions } from '../../core/navigation/page-actions.service';
import { initialsOf } from '../../core/account/account-session';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { UsersStore, type UserRow } from './users.store';
import { UserEditor } from './user-editor';
@Component({
  selector: 'pv-users',
  providers: [UsersStore],
  imports: [ButtonComponent, IconComponent],
  templateUrl: './users.page.html',
  styleUrl: './users.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersPage {
  protected readonly store = inject(UsersStore);
  protected readonly initials = initialsOf;
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly overlay = inject(OverlayService);
  private readonly actions = viewChild.required<TemplateRef<unknown>>('actions');
  constructor() {
    const bar = inject(PageActions),
      destroy = inject(DestroyRef);
    effect(() => {
      bar.show(this.actions(), destroy);
    });
    void this.store.load();
  }
  protected edit(original: UserRow | null, event: Event): void {
    this.store.formError.set('');
    this.overlay.open(UserEditor, {
      kind: this.android ? 'fullscreen' : 'drawer',
      label: original ? 'Edit user' : 'New user',
      data: { store: this.store, original },
      trigger: event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    });
  }
}
