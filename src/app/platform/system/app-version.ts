import { InjectionToken, inject } from '@angular/core';
import { App } from '@capacitor/app';
import { version } from '../../../../package.json';
import { IS_NATIVE_PLATFORM } from '../platform';
export const APP_VERSION = new InjectionToken<Promise<string>>('AppVersion', {
  providedIn: 'root',
  factory: () =>
    inject(IS_NATIVE_PLATFORM)
      ? App.getInfo()
          .then((info) => info.version)
          .catch(() => version)
      : Promise.resolve(version),
});
