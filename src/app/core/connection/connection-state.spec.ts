import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Api, type ConnectionHealth } from '../../api/core/api.service';
import { CLOCK } from '../clock/clock';
import { Connectivity } from '../connectivity/connectivity.service';
import { StockStore } from '../stock/stock.store';
import { CONNECTION_SOURCE } from './connection-config';
import { ConnectionState, loadedAt } from './connection-state';

function setup(loaded: Date | null = new Date(2026, 11, 12, 18, 42)) {
  const health = signal<ConnectionHealth>('ok');
  const device = signal(true);
  const lastUpdated = signal<Date | null>(loaded);
  const refresh = vi.fn(() => Promise.resolve());
  TestBed.configureTestingModule({
    providers: [
      { provide: Api, useValue: { health } },
      {
        provide: Connectivity,
        useValue: {
          deviceOnline: device,
          online: computed(() => device() && health() !== 'unreachable'),
        },
      },
      { provide: StockStore, useValue: { lastUpdated, refresh } },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 12, 19, 5) },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({
              grocy: { baseUrl: 'http://grocy.home.lan:9283', apiKey: 'key' },
              barcodeBuddy: null,
            }),
        },
      },
    ],
  });
  return { health, device, lastUpdated, refresh, state: TestBed.inject(ConnectionState) };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

describe('loadedAt', () => {
  it('shows the time for today and the day and time for earlier days', () => {
    const now = new Date(2026, 11, 12, 19, 5);
    expect(loadedAt(new Date(2026, 11, 12, 8, 4), now)).toBe('08:04');
    expect(loadedAt(new Date(2026, 11, 11, 18, 42), now)).toBe('Fri 11 Dec, 18:42');
  });
});

describe('ConnectionState', () => {
  it('has nothing to say while Grocy answers', async () => {
    const { state } = setup();
    await settle();
    expect(state.notice()).toBeNull();
  });

  it('reports a rejected key before anything else', async () => {
    const { health, device, state } = setup();
    device.set(false);
    health.set('unauthorized');
    await settle();
    expect(state.notice()).toEqual({ kind: 'unauthorized' });
  });

  it('explains an unreachable server, then shows the cached stock offline on request', async () => {
    const { health, refresh, state } = setup();
    await settle();
    health.set('unreachable');
    await settle();
    expect(state.notice()).toEqual({
      kind: 'unreachable',
      host: 'grocy.home.lan',
      cached: true,
    });
    state.viewOffline();
    expect(state.notice()).toEqual({ kind: 'offline', since: '18:42' });
    await state.retry();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(state.notice()?.kind).toBe('unreachable');
    state.viewOffline();
    health.set('ok');
    await settle();
    health.set('unreachable');
    expect(state.notice()?.kind).toBe('unreachable');
  });

  it('shows the offline banner without a time when nothing was loaded yet', async () => {
    const { device, state } = setup(null);
    device.set(false);
    await settle();
    expect(state.notice()).toEqual({ kind: 'offline', since: null });
  });

  it('loads again when the device comes back online', async () => {
    const { device, refresh } = setup();
    await settle();
    device.set(false);
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    device.set(true);
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
