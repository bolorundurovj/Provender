import { provideHttpClient } from '@angular/common/http';
import {
  type EnvironmentProviders,
  InjectionToken,
  inject,
  makeEnvironmentProviders,
} from '@angular/core';
import { IS_NATIVE_PLATFORM } from '../platform';
import { type HttpPort } from './http-port';
import { NativeHttpAdapter } from './native-http.adapter';
import { WebHttpAdapter } from './web-http.adapter';

export const HTTP_PORT = new InjectionToken<HttpPort>('HttpPort', {
  providedIn: 'root',
  factory: () => (inject(IS_NATIVE_PLATFORM) ? inject(NativeHttpAdapter) : inject(WebHttpAdapter)),
});

export function provideHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([provideHttpClient()]);
}
