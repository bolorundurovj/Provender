import { InjectionToken } from '@angular/core';
import { Capacitor } from '@capacitor/core';

export const IS_NATIVE_PLATFORM = new InjectionToken<boolean>('IsNativePlatform', {
  providedIn: 'root',
  factory: () => Capacitor.isNativePlatform(),
});
