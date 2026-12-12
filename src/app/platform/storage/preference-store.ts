import { InjectionToken } from '@angular/core';

export interface PreferenceStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

class LocalPreferenceStore implements PreferenceStore {
  constructor(private readonly storage: Storage | null) {}

  get(key: string): string | null {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  set(key: string, value: string): void {
    try {
      this.storage?.setItem(key, value);
    } catch {
      return;
    }
  }

  remove(key: string): void {
    try {
      this.storage?.removeItem(key);
    } catch {
      return;
    }
  }
}

export function localPreferenceStore(storage: Storage | null): PreferenceStore {
  return new LocalPreferenceStore(storage);
}

export const PREFERENCE_STORE = new InjectionToken<PreferenceStore>('PreferenceStore', {
  providedIn: 'root',
  factory: () => localPreferenceStore(typeof localStorage === 'undefined' ? null : localStorage),
});
