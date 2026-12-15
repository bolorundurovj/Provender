import { TestBed } from '@angular/core/testing';
import { PREFERENCE_STORE } from '../storage/preference-store';
import { ScanPreferences } from './scan-preferences';

describe('Scan preferences', () => {
  it('persists both choices and respects disabled vibration', () => {
    const data = new Map<string, string>();
    const store = {
      get: (key: string) => data.get(key) ?? null,
      set: (key: string, value: string) => data.set(key, value),
    };
    const prefs = () => {
      TestBed.configureTestingModule({
        providers: [{ provide: PREFERENCE_STORE, useValue: store }],
      });
      return TestBed.inject(ScanPreferences);
    };
    const first = prefs();
    expect(first.continuous()).toBe(true);
    expect(first.vibrate()).toBe(true);
    expect(first.camera()).toBe('');
    first.setContinuous(false);
    first.setVibrate(false);
    first.setCamera('camera-2');
    TestBed.resetTestingModule();
    const again = prefs();
    expect(again.continuous()).toBe(false);
    expect(again.camera()).toBe('camera-2');
    again.setCamera('');
    expect(data.get('provender.scan.camera')).toBe('');
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });
    try {
      again.feedback();
      expect(vibrate).not.toHaveBeenCalled();
      again.setVibrate(true);
      again.feedback();
      expect(vibrate).toHaveBeenCalledWith(35);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
