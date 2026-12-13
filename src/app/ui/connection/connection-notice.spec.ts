import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { type ConnectionNotice, ConnectionState } from '../../core/connection/connection-state';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';
import { ConnectionNoticeComponent } from './connection-notice.component';

function setup() {
  const notice = signal<ConnectionNotice | null>(null);
  const slow = signal<readonly { id: number }[]>([]);
  const state = { notice, retry: vi.fn(() => Promise.resolve()), viewOffline: vi.fn() };
  const cancel = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: ConnectionState, useValue: state },
      { provide: TransactionCoordinator, useValue: { slow, cancel } },
    ],
  });
  const fixture = TestBed.createComponent(ConnectionNoticeComponent);
  const element = fixture.nativeElement as HTMLElement;
  const render = (): void => {
    fixture.detectChanges();
  };
  const text = (): string => element.textContent.replace(/\s+/g, ' ').trim();
  const button = (label: string): HTMLButtonElement | undefined =>
    [...element.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
  return { notice, slow, state, cancel, element, render, text, button };
}

describe('ConnectionNoticeComponent', () => {
  it('shows nothing while the connection is fine', () => {
    const { render, element } = setup();
    render();
    expect(element.children).toHaveLength(0);
  });

  it('asks for a new key after a 401 and opens the connect page', async () => {
    const { notice, render, text, button, element } = setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    notice.set({ kind: 'unauthorized' });
    render();
    expect(text()).toBe(
      'Grocy rejected the API key The server responded with 401. The key may have been deleted. Create a new key in Grocy under Settings › Manage API keys. Enter a new key',
    );
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    button('Enter a new key')?.click();
    expect(navigate).toHaveBeenCalledWith(['/connect']);
    await expectNoSeriousA11yViolations(element);
  });

  it('offers Retry and View offline when the server cannot be reached', async () => {
    const { notice, state, render, text, button, element } = setup();
    notice.set({ kind: 'unreachable', host: 'grocy.home.lan', cached: true });
    render();
    expect(text()).toBe(
      "Can't reach grocy.home.lan Check that this device is on your home network or VPN. The last loaded stock overview is still available to read. Retry View offline",
    );
    button('Retry')?.click();
    button('View offline')?.click();
    expect(state.retry).toHaveBeenCalledTimes(1);
    expect(state.viewOffline).toHaveBeenCalledTimes(1);
    await expectNoSeriousA11yViolations(element);
    notice.set({ kind: 'unreachable', host: 'grocy.home.lan', cached: false });
    render();
    expect(button('View offline')).toBeUndefined();
    expect(text()).not.toContain('still available');
  });

  it('shows the offline banner with the time of the cached stock', () => {
    const { notice, render, text, element } = setup();
    notice.set({ kind: 'offline', since: '18:42' });
    render();
    expect(element.querySelector('[role="status"]')).not.toBeNull();
    expect(text()).toBe(
      'Offline. Showing stock as of 18:42. Bookings are disabled until the connection returns.',
    );
    notice.set({ kind: 'offline', since: null });
    render();
    expect(text()).toBe('Offline. Bookings are disabled until the connection returns.');
  });

  it('lets a booking that Grocy has not answered for 8 seconds be cancelled', () => {
    const { slow, cancel, render, text, button } = setup();
    slow.set([{ id: 4 }, { id: 5 }]);
    render();
    expect(text()).toBe(
      'Grocy has not responded for 8 seconds. The booking is still being sent. Cancel',
    );
    button('Cancel')?.click();
    expect(cancel.mock.calls).toEqual([[4], [5]]);
  });

  it('stays out of the way on the connect page', async () => {
    const { notice, render, element } = setup();
    await TestBed.inject(Router).navigateByUrl('/connect');
    notice.set({ kind: 'unauthorized' });
    render();
    expect(element.textContent.trim()).toBe('');
  });
});
