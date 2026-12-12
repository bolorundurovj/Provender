import { DOCUMENT } from '@angular/common';
import { InjectionToken, inject, isDevMode } from '@angular/core';
import { Capacitor } from '@capacitor/core';

export type UiPlatform = 'android' | 'web';

export const IS_NATIVE_PLATFORM = new InjectionToken<boolean>('IsNativePlatform', {
  providedIn: 'root',
  factory: () => Capacitor.isNativePlatform(),
});

const PREVIEW_KEY = 'provender.platform-preview';

export function previewPlatform(document: Document): UiPlatform | null {
  const view = document.defaultView;
  const requested = new URLSearchParams(document.location.search).get('platform');
  try {
    if (requested === 'android' || requested === 'web') {
      view?.sessionStorage.setItem(PREVIEW_KEY, requested);
      return requested;
    }
    const stored = view?.sessionStorage.getItem(PREVIEW_KEY);
    return stored === 'android' || stored === 'web' ? stored : null;
  } catch {
    return null;
  }
}

// Development builds can preview the Android shell in a browser with ?platform=android.
export const UI_PLATFORM = new InjectionToken<UiPlatform>('UiPlatform', {
  providedIn: 'root',
  factory: () => {
    if (inject(IS_NATIVE_PLATFORM)) {
      return 'android';
    }
    return (isDevMode() ? previewPlatform(inject(DOCUMENT)) : null) ?? 'web';
  },
});
