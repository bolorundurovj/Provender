import { TestBed } from '@angular/core/testing';
import { IS_NATIVE_PLATFORM } from '../platform';
import { NETWORK_STATUS, browserNetworkStatus, nativeNetworkStatus } from './network-status';
import { SYSTEM_BACK, nativeSystemBack } from './system-back';

function fakePlugin<E>() {
  const remove = vi.fn(() => Promise.resolve());
  let listener: ((event: E) => void) | undefined;
  return {
    remove,
    emit: (event: E) => listener?.(event),
    addListener: vi.fn((_name: string, handler: (event: E) => void) => {
      listener = handler;
      return Promise.resolve({ remove });
    }),
  };
}

describe('nativeNetworkStatus', () => {
  it('reads and follows the Capacitor network status', async () => {
    const plugin = fakePlugin<{ connected: boolean; connectionType: 'none' }>();
    const status = nativeNetworkStatus({
      getStatus: () => Promise.resolve({ connected: false, connectionType: 'none' }),
      addListener: plugin.addListener,
    });
    expect(await status.current()).toBe(false);
    const seen: boolean[] = [];
    const stop = status.watch((online) => seen.push(online));
    plugin.emit({ connected: true, connectionType: 'none' });
    expect(seen).toEqual([true]);
    expect(plugin.addListener).toHaveBeenCalledWith('networkStatusChange', expect.any(Function));
    stop();
    await vi.waitFor(() => {
      expect(plugin.remove).toHaveBeenCalled();
    });
  });
});

describe('browserNetworkStatus', () => {
  it('follows online and offline events and stops listening', async () => {
    const status = browserNetworkStatus(window);
    expect(await status.current()).toBe(navigator.onLine);
    const seen: boolean[] = [];
    const stop = status.watch((online) => seen.push(online));
    window.dispatchEvent(new Event('offline'));
    stop();
    window.dispatchEvent(new Event('online'));
    expect(seen).toEqual([navigator.onLine]);
  });

  it('treats a missing window as online', async () => {
    const status = browserNetworkStatus(null);
    expect(await status.current()).toBe(true);
    status.watch(() => undefined)();
  });
});

describe('nativeSystemBack', () => {
  it('forwards the back button and minimises the app', async () => {
    const plugin = fakePlugin<{ canGoBack: boolean }>();
    const minimizeApp = vi.fn(() => Promise.resolve());
    const back = nativeSystemBack({ addListener: plugin.addListener as never, minimizeApp });
    const handler = vi.fn();
    const stop = back.listen(handler);
    plugin.emit({ canGoBack: false });
    expect(handler).toHaveBeenCalledTimes(1);
    await back.minimize();
    expect(minimizeApp).toHaveBeenCalled();
    stop();
    await vi.waitFor(() => {
      expect(plugin.remove).toHaveBeenCalled();
    });
  });
});

describe('platform system tokens', () => {
  it('use the browser on the web, where back is left to the browser', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: IS_NATIVE_PLATFORM, useValue: false }],
    });
    expect(await TestBed.inject(NETWORK_STATUS).current()).toBe(navigator.onLine);
    const back = TestBed.inject(SYSTEM_BACK);
    back.listen(() => undefined)();
    await expect(back.minimize()).resolves.toBeUndefined();
  });

  it('use the Capacitor plugins on Android', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: IS_NATIVE_PLATFORM, useValue: true }],
    });
    expect(typeof TestBed.inject(NETWORK_STATUS).watch).toBe('function');
    expect(typeof TestBed.inject(SYSTEM_BACK).listen).toBe('function');
  });
});
