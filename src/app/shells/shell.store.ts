import { AccountSession, initialsOf } from '../core/account/account-session';
export { initialsOf } from '../core/account/account-session';
import { SignOutService } from '../ui/sign-out.service';
import { Injectable, computed, effect, inject } from '@angular/core';
import { CredentialStore } from '../core/credentials/credential-store';
@Injectable({ providedIn: 'root' })
export class ShellStore {
  private readonly session = inject(AccountSession);
  private readonly logout = inject(SignOutService);
  private readonly credentials = inject(CredentialStore);
  readonly account = this.session.user.asReadonly();
  readonly connected = this.credentials.connected;
  readonly host = computed(() => {
    const connection = this.credentials.connection();
    if (!connection) {
      return null;
    }
    try {
      return new URL(connection.grocy.baseUrl).host;
    } catch {
      return connection.grocy.baseUrl || null;
    }
  });
  readonly initials = computed(() => {
    const account = this.account();
    return account ? initialsOf(account.displayName) : '';
  });

  constructor() {
    void this.credentials.current();
    effect(() => {
      this.session.clear();
      if (this.credentials.connection()) {
        void this.session.refresh();
      }
    });
  }

  signOut(): Promise<void> {
    return this.logout.signOut();
  }
}
