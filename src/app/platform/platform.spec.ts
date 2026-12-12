import { TestBed } from '@angular/core/testing';
import { IS_NATIVE_PLATFORM, UI_PLATFORM, previewPlatform } from './platform';

describe('UI platform', () => {
  afterEach(() => {
    sessionStorage.clear();
    history.replaceState(null, '', '/');
  });

  it('uses the Android shell under Capacitor', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: IS_NATIVE_PLATFORM, useValue: true }],
    });
    expect(TestBed.inject(UI_PLATFORM)).toBe('android');
  });

  it('uses the web shell in a browser by default', () => {
    expect(TestBed.inject(UI_PLATFORM)).toBe('web');
  });

  it('previews the Android shell from the query and remembers it for the session', () => {
    history.replaceState(null, '', '/?platform=android');
    expect(TestBed.inject(UI_PLATFORM)).toBe('android');
    history.replaceState(null, '', '/stock');
    expect(previewPlatform(document)).toBe('android');
    history.replaceState(null, '', '/?platform=web');
    expect(previewPlatform(document)).toBe('web');
  });

  it('ignores unknown values and unavailable session storage', () => {
    history.replaceState(null, '', '/?platform=ios');
    expect(previewPlatform(document)).toBeNull();
    sessionStorage.setItem('provender.platform-preview', 'ios');
    expect(previewPlatform(document)).toBeNull();
    const broken = {
      location: { search: '?platform=android' },
      defaultView: {
        sessionStorage: {
          setItem: () => {
            throw new Error('blocked');
          },
        },
      },
    } as unknown as Document;
    expect(previewPlatform(broken)).toBeNull();
  });
});
