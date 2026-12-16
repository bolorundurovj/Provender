import { DEPLOYMENT } from '../../platform/deployment';
import { ChangeDetectionStrategy, Component, inject, linkedSignal, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { SignOutService } from '../../ui/sign-out.service';
import { initialsOf } from '../../core/account/account-session';
import { AccountStore } from './account.store';
@Component({
  selector: 'pv-account',
  imports: [FormsModule, RouterLink, ButtonComponent, IconComponent],
  providers: [AccountStore],
  templateUrl: './account.page.html',
  styleUrl: './account.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountPage {
  readonly deployment = inject(DEPLOYMENT);
  protected readonly store = inject(AccountStore);
  protected readonly session = this.store.session;
  protected readonly logout = inject(SignOutService);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly initials = initialsOf;
  protected readonly first = linkedSignal(() => this.session.user()?.first ?? '');
  protected readonly last = linkedSignal(() => this.session.user()?.last ?? '');
  protected readonly username = linkedSignal(() => this.session.user()?.username ?? '');
  protected readonly data = computed(() => ({
    first: this.first().trim(),
    last: this.last().trim(),
    username: this.username().trim(),
  }));
  protected readonly clean = computed(() => {
    const user = this.session.user(),
      d = this.data();
    return (
      !d.username ||
      (user?.username === d.username && user.first === d.first && user.last === d.last)
    );
  });
}
