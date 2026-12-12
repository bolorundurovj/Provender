import { InjectionToken, inject } from '@angular/core';
import { App, type AppPlugin } from '@capacitor/app';
import { IS_NATIVE_PLATFORM } from '../platform';

// The Android system back button. Registering a listener replaces Capacitor's default
// WebView history navigation, so the shell decides what back does.
export interface SystemBack {
  listen(handler: () => void): () => void;
  minimize(): Promise<void>;
}

export function nativeSystemBack(
  plugin: Pick<AppPlugin, 'addListener' | 'minimizeApp'>,
): SystemBack {
  return {
    listen: (handler) => {
      const handle = plugin.addListener('backButton', () => {
        handler();
      });
      return () => {
        void handle.then((registered) => registered.remove());
      };
    },
    minimize: () => plugin.minimizeApp(),
  };
}

const browserSystemBack: SystemBack = {
  listen: () => () => undefined,
  minimize: () => Promise.resolve(),
};

export const SYSTEM_BACK = new InjectionToken<SystemBack>('SystemBack', {
  providedIn: 'root',
  factory: () => (inject(IS_NATIVE_PLATFORM) ? nativeSystemBack(App) : browserSystemBack),
});
