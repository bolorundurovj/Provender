import { Injectable, inject, signal, computed } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { Api } from '../../api/core/api.service';
import { permissions, profile, users, type Person } from '../../api/grocy/accounts';
import { CredentialStore } from '../credentials/credential-store';

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (
    parts.length > 1 ? (parts[0]?.[0] ?? '') + (parts.at(-1)?.[0] ?? '') : name.trim().slice(0, 2)
  ).toUpperCase();
}
@Injectable({ providedIn: 'root' })
export class AccountSession {
  private readonly api = inject(Api);
  private readonly credentials = inject(CredentialStore);
  readonly user = signal<Person | null>(null);
  readonly userCount = signal<number | null>(null);
  async refreshUserCount(): Promise<void> {
    if (!this.admin()) return;
    const generation = this.generation;
    const result = await this.api.request(users());
    if (generation === this.generation) this.userCount.set(result.ok ? result.value.length : null);
  }
  readonly admin = signal(false);
  readonly base = computed(
    () => this.credentials.connection()?.grocy.baseUrl.replace(/\/+$/, '') ?? '',
  );
  readonly loading = signal(false);
  private generation = 0;
  clear(): void {
    this.generation++;
    this.userCount.set(null);
    this.user.set(null);
    this.admin.set(false);
    this.loading.set(false);
  }
  async refresh(): Promise<boolean> {
    const epoch = ++this.generation;
    this.loading.set(true);
    const result = await this.api.request(profile());
    if (epoch !== this.generation) return false;
    this.user.set(result.ok ? result.value : null);
    if (result.ok) {
      const access = await this.api.request(permissions(result.value.id));
      if (epoch !== this.generation) return false;
      this.admin.set(access.ok && access.value.includes(1));
    } else this.admin.set(false);
    this.loading.set(false);
    return this.admin();
  }
}
export const requireAdmin: CanActivateFn = async () => {
  const router = inject(Router);
  const session = inject(AccountSession);
  return (await session.refresh()) || router.parseUrl('/account');
};
