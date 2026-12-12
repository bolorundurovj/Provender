import { LiveAnnouncer } from '@angular/cdk/a11y';
import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { SNACKBAR_DURATION_MS, SnackbarService } from './snackbar.service';

describe('SnackbarService', () => {
  let service: SnackbarService;
  let container: HTMLElement;
  let announce: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    service = TestBed.inject(SnackbarService);
    container = TestBed.inject(OverlayContainer).getContainerElement();
    announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const snackbars = (): HTMLElement[] => [
    ...container.querySelectorAll<HTMLElement>('pv-snackbar'),
  ];

  it('shows the message with Undo, announces it politely and dismisses after 6 seconds', () => {
    const undo = vi.fn();
    service.show({ message: 'Consumed 1 Pot of Greek yoghurt', undo });
    TestBed.tick();
    expect(snackbars()[0]?.textContent).toContain('Consumed 1 Pot of Greek yoghurt');
    expect(snackbars()[0]?.querySelector('button')?.textContent).toBe('Undo');
    expect(announce).toHaveBeenCalledWith('Consumed 1 Pot of Greek yoghurt', 'polite');
    vi.advanceTimersByTime(SNACKBAR_DURATION_MS - 1);
    expect(snackbars()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(snackbars()).toHaveLength(0);
    expect(undo).not.toHaveBeenCalled();
  });

  it('invokes Undo once and dismisses', () => {
    const undo = vi.fn();
    service.show({ message: 'Consumed 1', undo });
    TestBed.tick();
    const button = snackbars()[0]?.querySelector('button');
    button?.click();
    button?.click();
    expect(undo).toHaveBeenCalledOnce();
    expect(snackbars()).toHaveLength(0);
    vi.advanceTimersByTime(SNACKBAR_DURATION_MS);
    expect(undo).toHaveBeenCalledOnce();
  });

  it('shows one snackbar at a time and restarts the timer', () => {
    service.show({ message: 'First' });
    TestBed.tick();
    vi.advanceTimersByTime(SNACKBAR_DURATION_MS - 1000);
    service.show({ message: 'Second' });
    TestBed.tick();
    expect(snackbars()).toHaveLength(1);
    expect(snackbars()[0]?.textContent).toContain('Second');
    expect(snackbars()[0]?.querySelector('button')).toBeNull();
    vi.advanceTimersByTime(SNACKBAR_DURATION_MS - 1);
    expect(snackbars()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(snackbars()).toHaveLength(0);
  });

  it('dismisses on request and ignores a dismiss without a snackbar', () => {
    service.dismiss();
    service.show({ message: 'Saved' });
    TestBed.tick();
    service.dismiss();
    expect(snackbars()).toHaveLength(0);
  });
});
