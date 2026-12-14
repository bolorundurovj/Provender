import { DOCUMENT } from '@angular/common';
import {
  DestroyRef,
  Injectable,
  InjectionToken,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { UI_PLATFORM } from '../../platform/platform';
import { PREFERENCE_STORE } from '../../platform/storage/preference-store';

export type ThemePreference = 'light' | 'dark' | 'system';
export type Theme = 'light' | 'dark';

export const THEME_PREFERENCE_KEY = 'provender.theme';

export const DARK_SCHEME_QUERY = new InjectionToken<MediaQueryList | null>('DarkSchemeQuery', {
  providedIn: 'root',
  factory: () => {
    const view = inject(DOCUMENT).defaultView;
    return typeof view?.matchMedia === 'function'
      ? view.matchMedia('(prefers-color-scheme: dark)')
      : null;
  },
});

const PREFERENCES: readonly ThemePreference[] = ['light', 'dark', 'system'];

function isPreference(value: string | null): value is ThemePreference {
  return PREFERENCES.some((preference) => preference === value);
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly store = inject(PREFERENCE_STORE);
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly query = inject(DARK_SCHEME_QUERY);
  private readonly preferenceState = signal<ThemePreference>(this.storedPreference());
  private readonly systemDark = signal(this.query?.matches ?? false);

  readonly systemIsDark = this.systemDark.asReadonly();
  readonly preference = this.preferenceState.asReadonly();
  readonly theme = computed<Theme>(() => {
    const preference = this.preferenceState();
    if (preference === 'system') {
      return this.systemDark() ? 'dark' : 'light';
    }
    return preference;
  });

  constructor() {
    this.root.dataset['platform'] = inject(UI_PLATFORM);
    const listener = (event: Pick<MediaQueryListEvent, 'matches'>): void => {
      this.systemDark.set(event.matches);
    };
    this.query?.addEventListener('change', listener);
    inject(DestroyRef).onDestroy(() => {
      this.query?.removeEventListener('change', listener);
    });
    effect(() => {
      this.root.dataset['theme'] = this.theme();
    });
  }

  setPreference(preference: ThemePreference): void {
    this.preferenceState.set(preference);
    this.store.set(THEME_PREFERENCE_KEY, preference);
  }

  private storedPreference(): ThemePreference {
    const stored = this.store.get(THEME_PREFERENCE_KEY);
    return isPreference(stored) ? stored : 'system';
  }
}
