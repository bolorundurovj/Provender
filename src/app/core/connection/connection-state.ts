import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { CLOCK, localIsoDate } from '../clock/clock';
import { Connectivity } from '../connectivity/connectivity.service';
import { StockStore } from '../stock/stock.store';
import { CONNECTION_SOURCE } from './connection-config';

export type ConnectionNotice =
  | { readonly kind: 'unauthorized' }
  | { readonly kind: 'unreachable'; readonly host: string; readonly cached: boolean }
  | { readonly kind: 'offline'; readonly since: string | null };

const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function time(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// The time cached stock was loaded: "18:42" today, "Fri 11 Dec, 18:42" on another day, so cached
// data is never shown as current.
export function loadedAt(loaded: Date, now: Date): string {
  return localIsoDate(loaded) === localIsoDate(now)
    ? time(loaded)
    : `${DAY.format(loaded).replace(',', '')}, ${time(loaded)}`;
}

// What the user needs to know about the connection to Grocy (R-CON-3, R-CON-4, States S2, S3).
@Injectable({ providedIn: 'root' })
export class ConnectionState {
  private readonly api = inject(Api);
  private readonly connectivity = inject(Connectivity);
  private readonly stock = inject(StockStore);
  private readonly now = inject(CLOCK);
  private readonly host = signal('');
  private readonly viewingOffline = signal(false);
  private readonly source = inject(CONNECTION_SOURCE);

  readonly notice = computed<ConnectionNotice | null>(() => {
    const health = this.api.health();
    if (health === 'unauthorized') return { kind: 'unauthorized' };
    const loaded = this.stock.lastUpdated();
    if (health === 'unreachable' && this.connectivity.deviceOnline() && !this.viewingOffline()) {
      return { kind: 'unreachable', host: this.host(), cached: loaded !== null };
    }
    if (!this.connectivity.online()) {
      return { kind: 'offline', since: loaded ? loadedAt(loaded, this.now()) : null };
    }
    return null;
  });

  constructor() {
    // Read when it is needed: the server can change on the connect page.
    effect(() => {
      if (this.api.health() === 'unreachable') {
        untracked(() => void this.readHost());
      }
    });
    let wasOnline = this.connectivity.deviceOnline();
    effect(() => {
      const online = this.connectivity.deviceOnline();
      if (online && !wasOnline) {
        untracked(() => void this.retry());
      }
      wasOnline = online;
    });
    effect(() => {
      if (this.api.health() === 'ok') {
        untracked(() => {
          this.viewingOffline.set(false);
        });
      }
    });
  }

  retry(): Promise<void> {
    this.viewingOffline.set(false);
    return this.stock.refresh();
  }

  viewOffline(): void {
    this.viewingOffline.set(true);
  }

  private async readHost(): Promise<void> {
    const config = await this.source.current();
    this.host.set(config ? new URL(config.grocy.baseUrl).hostname : '');
  }
}
