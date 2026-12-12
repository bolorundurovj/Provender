import { InjectionToken } from '@angular/core';

export const CLOCK = new InjectionToken<() => Date>('Clock', {
  providedIn: 'root',
  factory: () => () => new Date(),
});

export function localIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear())}-${month}-${day}`;
}
