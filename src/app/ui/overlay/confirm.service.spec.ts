import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { ConfirmService } from './confirm.service';

describe('ConfirmService', () => {
  const options = {
    title: 'Delete location Cellar?',
    body: '3 products use Cellar as their default location.',
    confirmLabel: 'Delete',
  };

  function buttons(): HTMLButtonElement[] {
    const container = TestBed.inject(OverlayContainer).getContainerElement();
    return [...container.querySelectorAll<HTMLButtonElement>('pv-confirm-dialog button')];
  }

  it('states what else is affected and resolves true on confirm', async () => {
    const result = TestBed.inject(ConfirmService).confirm(options);
    TestBed.tick();
    const container = TestBed.inject(OverlayContainer).getContainerElement();
    const panel = container.querySelector('pv-overlay-panel');
    expect(panel?.getAttribute('role')).toBe('alertdialog');
    expect(panel?.textContent).toContain('3 products use Cellar');
    await expectNoSeriousA11yViolations(container);
    buttons()[1]?.click();
    expect(await result).toBe(true);
  });

  it('resolves false on cancel', async () => {
    const result = TestBed.inject(ConfirmService).confirm(options);
    TestBed.tick();
    buttons()[0]?.click();
    expect(await result).toBe(false);
  });

  it('resolves false when dismissed without a choice', async () => {
    const service = TestBed.inject(ConfirmService);
    const result = service.confirm(options);
    TestBed.tick();
    const container = TestBed.inject(OverlayContainer).getContainerElement();
    container.querySelector<HTMLElement>('.pv-scrim')?.click();
    expect(await result).toBe(false);
  });
});
