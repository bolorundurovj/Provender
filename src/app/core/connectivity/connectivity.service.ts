import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class Connectivity {
  private readonly onlineState: ReturnType<typeof signal<boolean>>;

  readonly online: () => boolean;

  constructor() {
    const view = inject(DOCUMENT).defaultView;
    this.onlineState = signal(view?.navigator.onLine ?? true);
    this.online = this.onlineState.asReadonly();
    const update = (): void => {
      this.onlineState.set(view?.navigator.onLine ?? true);
    };
    view?.addEventListener('online', update);
    view?.addEventListener('offline', update);
    inject(DestroyRef).onDestroy(() => {
      view?.removeEventListener('online', update);
      view?.removeEventListener('offline', update);
    });
  }
}
