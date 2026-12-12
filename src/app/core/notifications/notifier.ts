import { InjectionToken } from '@angular/core';

export interface Notification {
  readonly message: string;
  readonly undo?: () => void;
}

export interface Notifier {
  show(notification: Notification): void;
}

export const NOTIFIER = new InjectionToken<Notifier>('Notifier');
