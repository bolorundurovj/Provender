import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { NETWORK_STATUS } from '../../platform/system/network-status';

@Injectable({ providedIn: 'root' })
export class Connectivity {
  private readonly onlineState = signal(inject(DOCUMENT).defaultView?.navigator.onLine ?? true);

  readonly online = this.onlineState.asReadonly();

  constructor() {
    const status = inject(NETWORK_STATUS);
    let watched = false;
    const stop = status.watch((online) => {
      watched = true;
      this.onlineState.set(online);
    });
    void status.current().then((online) => {
      if (!watched) {
        this.onlineState.set(online);
      }
    });
    inject(DestroyRef).onDestroy(stop);
  }
}
