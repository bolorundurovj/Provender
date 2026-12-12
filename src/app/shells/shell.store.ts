import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../api/core/api.service';
import { type CurrentUser, getCurrentUser } from '../api/grocy/user';
import { CONNECT_PATH } from '../core/connection/require-connection.guard';
import { CredentialStore } from '../core/credentials/credential-store';
import { ConfirmService } from '../ui/overlay/confirm.service';

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0] ?? '';
  const last = words.at(-1) ?? '';
  const initials = words.length > 1 ? first.charAt(0) + last.charAt(0) : first.slice(0, 2);
  return initials.toUpperCase();
}

@Injectable({ providedIn: 'root' })
export class ShellStore {
  private readonly api = inject(Api);
  private readonly credentials = inject(CredentialStore);
  private readonly confirmation = inject(ConfirmService);
  private readonly router = inject(Router);
  private readonly accountState = signal<CurrentUser | null>(null);

  readonly account = this.accountState.asReadonly();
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
    const account = this.accountState();
    return account ? initialsOf(account.displayName) : '';
  });

  constructor() {
    void this.credentials.current();
    effect(() => {
      if (this.credentials.connected()) {
        void this.loadAccount();
      } else {
        this.accountState.set(null);
      }
    });
  }

  async signOut(): Promise<void> {
    const confirmed = await this.confirmation.confirm({
      title: 'Sign out of this device?',
      body: 'The Grocy server address and API key are removed from this device. Your data in Grocy is not affected.',
      confirmLabel: 'Sign out',
    });
    if (!confirmed) {
      return;
    }
    await this.credentials.signOut();
    await this.router.navigateByUrl(CONNECT_PATH);
  }

  private async loadAccount(): Promise<void> {
    const result = await this.api.request(getCurrentUser());
    this.accountState.set(result.ok ? result.value : null);
  }
}
