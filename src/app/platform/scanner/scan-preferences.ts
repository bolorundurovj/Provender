import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { PREFERENCE_STORE } from '../storage/preference-store';

let context: AudioContext | null = null;

// A short 880 Hz beep through Web Audio, so no sound file ships with the app.
function playTone(): void {
  if (typeof AudioContext !== 'function') return;
  context ??= new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = 880;
  gain.gain.value = 0.1;
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.08);
}

export const SCAN_TONE = new InjectionToken<() => void>('ScanTone', {
  providedIn: 'root',
  factory: () => playTone,
});

@Injectable({ providedIn: 'root' })
export class ScanPreferences {
  private readonly storage = inject(PREFERENCE_STORE);
  private readonly tone = inject(SCAN_TONE);
  readonly continuous = signal(this.storage.get('provender.scan.continuous') !== 'false');
  readonly vibrate = signal(this.storage.get('provender.scan.vibrate') !== 'false');
  readonly sound = signal(this.storage.get('provender.scan.sound') === 'true');
  readonly camera = signal(this.storage.get('provender.scan.camera') ?? '');
  setContinuous(value: boolean): void {
    this.continuous.set(value);
    this.storage.set('provender.scan.continuous', String(value));
  }
  setVibrate(value: boolean): void {
    this.vibrate.set(value);
    this.storage.set('provender.scan.vibrate', String(value));
  }
  setSound(value: boolean): void {
    this.sound.set(value);
    this.storage.set('provender.scan.sound', String(value));
  }
  setCamera(deviceId: string): void {
    this.camera.set(deviceId);
    this.storage.set('provender.scan.camera', deviceId);
  }
  feedback(vibrate = true): void {
    if (vibrate && this.vibrate() && typeof navigator.vibrate === 'function') navigator.vibrate(35);
    if (this.sound()) this.tone();
  }
}
