import { provideHttpClient } from '@angular/common/http';
import {
  type EnvironmentProviders,
  InjectionToken,
  inject,
  makeEnvironmentProviders,
} from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { type HttpPort } from './http-port';
import { NativeHttpAdapter } from './native-http.adapter';
import { WebHttpAdapter } from './web-http.adapter';

export const IS_NATIVE_PLATFORM = new InjectionToken<boolean>('IsNativePlatform', {
  providedIn: 'root',
  factory: () => Capacitor.isNativePlatform(),
});

export const HTTP_PORT = new InjectionToken<HttpPort>('HttpPort', {
  providedIn: 'root',
  factory: () => (inject(IS_NATIVE_PLATFORM) ? inject(NativeHttpAdapter) : inject(WebHttpAdapter)),
});

export function provideHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([provideHttpClient()]);
}
