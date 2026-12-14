import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';
import { CredentialStore } from '../credentials/credential-store';

@Injectable({ providedIn: 'root' })
export class HomeName {
  private readonly preferences = inject(PREFERENCE_STORE);
  private readonly connection = inject(CredentialStore).connection;
  private readonly key = computed(() => {
    const url = this.connection()?.grocy.baseUrl.replace(/\/+$/, '');
    return url ? 'provender.homeName.' + url : null;
  });
  private readonly name = linkedSignal(() => {
    const key = this.key();
    return key ? (this.preferences.get(key) ?? '') : '';
  });
  readonly value = this.name.asReadonly();
  readonly fallback = 'A Grocy client';
  readonly label = computed(() => this.value().trim() || this.fallback);
  set(value: string): void {
    const key = this.key();
    if (!key) return;
    this.name.set(value);
    const trimmed = value.trim();
    if (trimmed) this.preferences.set(key, trimmed);
    else this.preferences.remove(key);
  }
}
