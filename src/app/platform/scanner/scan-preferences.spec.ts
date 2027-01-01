import { TestBed } from '@angular/core/testing';
import { PREFERENCE_STORE } from '../storage/preference-store';
import { SCAN_TONE, ScanPreferences } from './scan-preferences';

describe('Scan preferences', () => {
  it('persists both choices and respects disabled vibration', () => {
    const data = new Map<string, string>();
    const store = {
      get: (key: string) => data.get(key) ?? null,
      set: (key: string, value: string) => data.set(key, value),
    };
    const tone = vi.fn();
    const prefs = () => {
      TestBed.configureTestingModule({
        providers: [
          { provide: PREFERENCE_STORE, useValue: store },
          { provide: SCAN_TONE, useValue: tone },
        ],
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
      again.feedback(false);
      expect(vibrate).toHaveBeenCalledTimes(1);
      expect(tone).not.toHaveBeenCalled();
      again.setSound(true);
      again.feedback(false);
      expect(tone).toHaveBeenCalledTimes(1);
      expect(data.get('provender.scan.sound')).toBe('true');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Scan tone', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('plays a short beep through Web Audio', () => {
    const stop = vi.fn();
    const start = vi.fn();
    const connect = vi.fn((node: unknown) => node);
    class FakeContext {
      readonly currentTime = 2;
      readonly destination = {};
      createOscillator() {
        return { frequency: { value: 0 }, connect, start, stop };
      }
      createGain() {
        return { gain: { value: 1 }, connect };
      }
    }
    vi.stubGlobal('AudioContext', FakeContext);
    TestBed.inject(SCAN_TONE)();
    expect(start).toHaveBeenCalled();
    expect(stop).toHaveBeenCalledWith(2.08);
  });

  it('stays silent without Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(() => {
      TestBed.inject(SCAN_TONE)();
    }).not.toThrow();
  });
});
