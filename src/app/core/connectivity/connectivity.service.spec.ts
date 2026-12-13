import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Api, type ConnectionHealth } from '../../api/core/api.service';
import { NETWORK_STATUS } from '../../platform/system/network-status';
import { Connectivity } from './connectivity.service';

const health = signal<ConnectionHealth>('ok');

beforeEach(() => {
  health.set('ok');
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { health } }] });
});

describe('Connectivity', () => {
  it('is offline for bookings while Grocy cannot be reached, and back after an answer', () => {
    const connectivity = TestBed.inject(Connectivity);
    health.set('unreachable');
    expect(connectivity.online()).toBe(false);
    expect(connectivity.deviceOnline()).toBe(true);
    health.set('ok');
    expect(connectivity.online()).toBe(true);
  });

  it('follows the browser online and offline events', () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const connectivity = TestBed.inject(Connectivity);
    expect(connectivity.online()).toBe(true);
    onLine.mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(connectivity.online()).toBe(false);
    onLine.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    expect(connectivity.online()).toBe(true);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { health } }] });
    onLine.mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(connectivity.online()).toBe(true);
    onLine.mockRestore();
  });
});

describe('Connectivity with the native network status', () => {
  function setup(initial: boolean) {
    let listener: (online: boolean) => void = () => undefined;
    let resolveCurrent: (online: boolean) => void = () => undefined;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { health } },
        {
          provide: NETWORK_STATUS,
          useValue: {
            current: () =>
              new Promise<boolean>((resolve) => {
                resolveCurrent = resolve;
              }),
            watch: (next: (online: boolean) => void) => {
              listener = next;
              return () => undefined;
            },
          },
        },
      ],
    });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(initial);
    const connectivity = TestBed.inject(Connectivity);
    return {
      connectivity,
      emit: (online: boolean) => {
        listener(online);
      },
      resolveCurrent,
    };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('takes the plugin status once it is known', async () => {
    const { connectivity, resolveCurrent } = setup(true);
    resolveCurrent(false);
    await vi.waitFor(() => {
      expect(connectivity.online()).toBe(false);
    });
  });

  it('keeps a newer change over a late initial status', async () => {
    const { connectivity, emit, resolveCurrent } = setup(true);
    emit(false);
    resolveCurrent(true);
    await Promise.resolve();
    expect(connectivity.online()).toBe(false);
  });
});
