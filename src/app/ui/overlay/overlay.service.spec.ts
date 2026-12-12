import { OverlayContainer } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle, type OverlayKind } from './overlay-ref';
import { OverlayService } from './overlay.service';

@Component({
  template: `<p>{{ data }}</p>
    <button type="button" class="first" (click)="handle.close('saved')">Save</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ContentComponent {
  protected readonly handle = inject<OverlayHandle<string>>(OVERLAY_HANDLE);
  protected readonly data = inject<string>(OVERLAY_DATA);
}

@Component({
  template: `<p>No focusable content</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StaticComponent {}

describe('OverlayService', () => {
  let service: OverlayService;
  let container: HTMLElement;
  let trigger: HTMLButtonElement;

  beforeEach(() => {
    service = TestBed.inject(OverlayService);
    container = TestBed.inject(OverlayContainer).getContainerElement();
    trigger = document.createElement('button');
    trigger.textContent = 'Open';
    document.body.append(trigger);
    trigger.focus();
  });

  afterEach(() => {
    trigger.remove();
  });

  function open(kind: OverlayKind = 'drawer', label = 'Purchase'): OverlayHandle<string> {
    const handle = service.open<string, string>(ContentComponent, { kind, label, data: label });
    TestBed.tick();
    return handle;
  }

  function panels(): HTMLElement[] {
    return [...container.querySelectorAll<HTMLElement>('pv-overlay-panel')];
  }

  function escape(): void {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
  }

  it('renders the content in a labelled modal panel and passes axe', async () => {
    open('drawer', 'Purchase');
    const [panel] = panels();
    expect(panel?.getAttribute('role')).toBe('dialog');
    expect(panel?.getAttribute('aria-modal')).toBe('true');
    expect(panel?.getAttribute('aria-label')).toBe('Purchase');
    expect(panel?.className).toContain('panel--drawer');
    expect(panel?.textContent).toContain('Purchase');
    expect(container.querySelector('.pv-scrim')).not.toBeNull();
    await expectNoSeriousA11yViolations(container);
  });

  it('moves focus into the panel and back to the trigger on close', async () => {
    const handle = open();
    await new Promise((resolve) => setTimeout(resolve));
    expect(panels()[0]?.contains(document.activeElement)).toBe(true);
    handle.close('done');
    expect(await handle.closed).toBe('done');
    expect(document.activeElement).toBe(trigger);
    expect(panels()).toHaveLength(0);
    expect(service.count()).toBe(0);
  });

  it('focuses the panel itself when it has nothing focusable', async () => {
    service.open(StaticComponent, { kind: 'sheet', label: 'Status' });
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    const [panel] = panels();
    expect(panel?.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(panel);
    expect(panel?.querySelector('.panel__handle')).not.toBeNull();
  });

  it('closes only the top overlay on Escape', async () => {
    const first = open('drawer', 'Purchase');
    await new Promise((resolve) => setTimeout(resolve));
    const second = open('dialog', 'New store');
    await new Promise((resolve) => setTimeout(resolve));
    escape();
    expect(second.open).toBe(false);
    expect(first.open).toBe(true);
    expect(panels()).toHaveLength(1);
    escape();
    expect(first.open).toBe(false);
    expect(await second.closed).toBeUndefined();
  });

  it('closes the top overlay on browser or system back without leaving history behind', async () => {
    const back = vi.spyOn(history, 'back');
    const first = open();
    const second = open('dialog');
    history.replaceState({ pvOverlay: first.id }, '');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(second.open).toBe(false);
    expect(first.open).toBe(true);
    expect(back).not.toHaveBeenCalled();
    first.close();
    expect(back).toHaveBeenCalledOnce();
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(service.count()).toBe(0);
    back.mockRestore();
    await first.closed;
  });

  it('does not undo a navigation made while the overlay was open', () => {
    const back = vi.spyOn(history, 'back');
    const handle = open('nav-drawer');
    history.pushState({ navigationId: 2 }, '');
    handle.close();
    expect(back).not.toHaveBeenCalled();
    back.mockRestore();
  });

  it('closes from the scrim and reports the top overlay through closeTop', () => {
    const handle = open();
    container.querySelector<HTMLElement>('.pv-scrim')?.click();
    expect(handle.open).toBe(false);
    expect(service.closeTop()).toBe(false);
    const next = open('fullscreen');
    expect(service.closeTop()).toBe(true);
    expect(next.open).toBe(false);
  });

  it('ignores a second close', async () => {
    const handle = open();
    handle.close('a');
    handle.close('b');
    expect(await handle.closed).toBe('a');
  });

  it('positions a menu next to its trigger without a scrim or modal role', () => {
    service.open(ContentComponent, { kind: 'menu', label: 'Actions', trigger, data: 'x' });
    TestBed.tick();
    const [panel] = panels();
    expect(panel?.getAttribute('role')).toBeNull();
    expect(panel?.getAttribute('aria-modal')).toBeNull();
    expect(container.querySelector('.pv-backdrop-clear')).not.toBeNull();
    service.closeTop();
    service.open(ContentComponent, { kind: 'menu', label: 'Actions', trigger: null, data: 'x' });
    TestBed.tick();
    expect(panels()).toHaveLength(1);
  });

  it.each(['wide-drawer', 'nav-drawer', 'sheet', 'fullscreen', 'dialog'] as const)(
    'opens a %s panel',
    (kind) => {
      open(kind);
      expect(panels()[0]?.className).toContain(`panel--${kind}`);
    },
  );
});
