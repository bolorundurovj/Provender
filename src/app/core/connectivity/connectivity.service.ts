import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { NETWORK_STATUS } from '../../platform/system/network-status';

@Injectable({ providedIn: 'root' })
export class Connectivity {
  private readonly api = inject(Api);
  private readonly deviceState = signal(inject(DOCUMENT).defaultView?.navigator.onLine ?? true);

  // The device has a network connection.
  readonly deviceOnline = this.deviceState.asReadonly();
  // Grocy can be used: the device is online and the server answered the last request.
  // Bookings are offered only while this is true (R-CON-4).
  readonly online = computed(() => this.deviceState() && this.api.health() !== 'unreachable');

  constructor() {
    const status = inject(NETWORK_STATUS);
    let watched = false;
    const stop = status.watch((online) => {
      watched = true;
      this.deviceState.set(online);
    });
    void status.current().then((online) => {
      if (!watched) {
        this.deviceState.set(online);
      }
    });
    inject(DestroyRef).onDestroy(stop);
  }
}
