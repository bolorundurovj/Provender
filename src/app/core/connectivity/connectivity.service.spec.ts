import { TestBed } from '@angular/core/testing';
import { Connectivity } from './connectivity.service';

describe('Connectivity', () => {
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
    onLine.mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(connectivity.online()).toBe(true);
    onLine.mockRestore();
  });
});
