import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { OverlayGalleryPage } from './overlay-gallery.page';

describe('OverlayGalleryPage', () => {
  afterEach(() => {
    delete document.documentElement.dataset['platform'];
    history.replaceState(null, '', '/');
  });

  async function render(): Promise<{ element: HTMLElement; detect: () => Promise<void> }> {
    const fixture = TestBed.createComponent(OverlayGalleryPage);
    await fixture.whenStable();
    return { element: fixture.nativeElement as HTMLElement, detect: () => fixture.whenStable() };
  }

  const overlay = (): HTMLElement => TestBed.inject(OverlayContainer).getContainerElement();

  function button(root: ParentNode, name: string): HTMLButtonElement {
    const found = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.textContent.trim() === name,
    );
    if (!found) throw new Error(`Missing button ${name}`);
    return found;
  }

  it.each(['android', 'web'])('applies the %s platform from the query', async (platform) => {
    history.replaceState(null, '', `/?platform=${platform}`);
    await render();
    expect(document.documentElement.dataset['platform']).toBe(platform);
  });

  it('ignores an unknown platform', async () => {
    history.replaceState(null, '', '/?platform=ios');
    await render();
    expect(document.documentElement.dataset['platform']).toBeUndefined();
  });

  it('opens a panel, a nested dialog from it and closes both', async () => {
    const { element } = await render();
    button(element, 'Open drawer').click();
    TestBed.tick();
    expect(overlay().textContent).toContain('Sample drawer');
    button(overlay(), 'Open nested dialog').click();
    TestBed.tick();
    expect(overlay().querySelectorAll('pv-overlay-panel')).toHaveLength(2);
    button(overlay(), 'Close').click();
    TestBed.tick();
    button(overlay(), 'Close').click();
    TestBed.tick();
    expect(overlay().querySelectorAll('pv-overlay-panel')).toHaveLength(0);
  });

  it('reports the confirm choice and counts undo', async () => {
    const { element, detect } = await render();
    button(element, 'Delete location').click();
    TestBed.tick();
    button(overlay(), 'Cancel').click();
    await detect();
    expect(element.textContent).toContain('Kept');
    button(element, 'Delete location').click();
    TestBed.tick();
    button(overlay(), 'Delete').click();
    await detect();
    expect(element.textContent).toContain('Deleted');
    button(element, 'Consume 1').click();
    TestBed.tick();
    button(overlay(), 'Undo').click();
    await detect();
    expect(element.textContent).toContain('Undone 1');
  });
});
