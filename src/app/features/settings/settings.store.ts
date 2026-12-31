import { inject, Injectable, signal, computed } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { getSystemInfo } from '../../api/grocy/system';
import {
  getCurrentUser,
  getDueSoonDays,
  setDueSoonDays,
  type CurrentUser,
} from '../../api/grocy/user';
import { CredentialStore } from '../../core/credentials/credential-store';
import { StockStore } from '../../core/stock/stock.store';
import { HttpPolicy, type HttpPolicyMode } from '../../platform/http/http-policy';

@Injectable()
export class SettingsStore {
  private readonly api = inject(Api);
  private readonly stock = inject(StockStore);
  private readonly connection = inject(CredentialStore);
  readonly httpPolicy = inject(HttpPolicy);
  readonly url = computed(() => this.connection.connection()?.grocy.baseUrl ?? '');
  readonly keySuffix = computed(() => {
    const key = this.connection.connection()?.grocy.apiKey ?? '';
    return key.length >= 4 ? key.slice(-4) : '';
  });
  readonly version = signal<string | null>(null);
  readonly user = signal<CurrentUser | null>(null);
  readonly days = signal<number | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  async load(): Promise<void> {
    if (this.loading() || this.saving()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const [system, user, days] = await Promise.all([
        this.api.request(getSystemInfo()),
        this.api.request(getCurrentUser()),
        this.api.request(getDueSoonDays()),
      ]);
      this.version.set(system.ok ? system.value.version : null);
      this.user.set(user.ok ? user.value : null);
      this.days.set(days.ok ? days.value : null);
      if (!system.ok || !user.ok || !days.ok) this.error.set('Some settings could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }
  async change(delta: 1 | -1): Promise<void> {
    const days = this.days();
    if (this.loading() || this.saving() || days === null || days + delta < 1) return;
    this.saving.set(true);
    try {
      const saved = await this.api.request(setDueSoonDays(days + delta));
      if (!saved.ok) {
        this.error.set('Grocy could not save the due soon days.');
        return;
      }
      this.days.set(days + delta);
      this.error.set('');
      await this.stock.refresh();
    } finally {
      this.saving.set(false);
    }
  }
  setHttpPolicy(mode: HttpPolicyMode): void {
    this.httpPolicy.setMode(mode);
    void this.load();
    void this.stock.refresh();
  }
}
