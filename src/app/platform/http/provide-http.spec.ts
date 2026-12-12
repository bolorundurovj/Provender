import { TestBed } from '@angular/core/testing';
import { NATIVE_HTTP_PLUGIN, NativeHttpAdapter } from './native-http.adapter';
import { IS_NATIVE_PLATFORM } from '../platform';
import { HTTP_PORT, provideHttp } from './provide-http';
import { WebHttpAdapter } from './web-http.adapter';

describe('HTTP_PORT', () => {
  it('uses the web adapter in a browser', () => {
    TestBed.configureTestingModule({ providers: [provideHttp()] });
    expect(TestBed.inject(IS_NATIVE_PLATFORM)).toBe(false);
    expect(TestBed.inject(HTTP_PORT)).toBeInstanceOf(WebHttpAdapter);
  });

  it('uses the native adapter under Capacitor', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttp(),
        { provide: IS_NATIVE_PLATFORM, useValue: true },
        { provide: NATIVE_HTTP_PLUGIN, useValue: { request: vi.fn() } },
      ],
    });
    expect(TestBed.inject(HTTP_PORT)).toBeInstanceOf(NativeHttpAdapter);
  });
});
