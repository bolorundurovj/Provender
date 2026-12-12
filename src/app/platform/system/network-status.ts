import { DOCUMENT } from '@angular/common';
import { InjectionToken, inject } from '@angular/core';
import { Network, type NetworkPlugin } from '@capacitor/network';
import { IS_NATIVE_PLATFORM } from '../platform';

export interface NetworkStatus {
  current(): Promise<boolean>;
  watch(listener: (online: boolean) => void): () => void;
}

export function nativeNetworkStatus(
  plugin: Pick<NetworkPlugin, 'getStatus' | 'addListener'>,
): NetworkStatus {
  return {
    current: async () => (await plugin.getStatus()).connected,
    watch: (listener) => {
      const handle = plugin.addListener('networkStatusChange', (status) => {
        listener(status.connected);
      });
      return () => {
        void handle.then((registered) => registered.remove());
      };
    },
  };
}

export function browserNetworkStatus(view: Window | null): NetworkStatus {
  const online = (): boolean => view?.navigator.onLine ?? true;
  return {
    current: () => Promise.resolve(online()),
    watch: (listener) => {
      const update = (): void => {
        listener(online());
      };
      view?.addEventListener('online', update);
      view?.addEventListener('offline', update);
      return () => {
        view?.removeEventListener('online', update);
        view?.removeEventListener('offline', update);
      };
    },
  };
}

export const NETWORK_STATUS = new InjectionToken<NetworkStatus>('NetworkStatus', {
  providedIn: 'root',
  factory: () =>
    inject(IS_NATIVE_PLATFORM)
      ? nativeNetworkStatus(Network)
      : browserNetworkStatus(inject(DOCUMENT).defaultView),
});
