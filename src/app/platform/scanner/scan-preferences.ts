import { Injectable, inject, signal } from '@angular/core';
import { PREFERENCE_STORE } from '../storage/preference-store';

@Injectable({ providedIn: 'root' })
export class ScanPreferences {
  private readonly storage = inject(PREFERENCE_STORE);
  readonly continuous = signal(this.storage.get('provender.scan.continuous') !== 'false');
  readonly vibrate = signal(this.storage.get('provender.scan.vibrate') !== 'false');
  setContinuous(value: boolean): void {
    this.continuous.set(value);
    this.storage.set('provender.scan.continuous', String(value));
  }
  setVibrate(value: boolean): void {
    this.vibrate.set(value);
    this.storage.set('provender.scan.vibrate', String(value));
  }
  feedback(): void {
    if (this.vibrate() && typeof navigator.vibrate === 'function') navigator.vibrate(35);
  }
}
