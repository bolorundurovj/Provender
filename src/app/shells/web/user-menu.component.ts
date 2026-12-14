import { AccountSession } from '../../core/account/account-session';
import { ChangeDetectionStrategy, Component, ElementRef, inject } from '@angular/core';
import { OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';

export type UserMenuChoice = 'account' | 'users' | 'settings' | 'sign-out';

@Component({
  selector: 'pv-user-menu',
  template: `<div role="menu" aria-label="Account" class="menu">
    <button type="button" role="menuitem" class="menu__item" (click)="choose('account')">
      My account
    </button>
    @if (admin()) {
      <button type="button" role="menuitem" class="menu__item" (click)="choose('users')">
        Users and permissions
      </button>
    }
    <button type="button" role="menuitem" class="menu__item" (click)="choose('settings')">
      Settings
    </button>
    <hr class="menu__divider" />
    <button
      type="button"
      role="menuitem"
      class="menu__item menu__item--danger"
      (click)="choose('sign-out')"
    >
      Sign out
    </button>
  </div>`,
  styleUrl: './user-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown)': 'onKeydown($event)' },
})
export class UserMenuComponent {
  protected readonly admin = inject(AccountSession).admin;
  private readonly handle = inject<OverlayHandle<UserMenuChoice>>(OVERLAY_HANDLE);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  protected choose(choice: UserMenuChoice): void {
    this.handle.close(choice);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const items = [
      ...this.element.nativeElement.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
    ];
    const index = items.findIndex((item) => item === document.activeElement);
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step !== 0) {
      event.preventDefault();
      items[(index + step + items.length) % items.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      (event.key === 'Home' ? items[0] : items.at(-1))?.focus();
    }
  }
}
