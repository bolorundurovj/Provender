import { TestBed } from '@angular/core/testing';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { ComponentGalleryPage } from './component-gallery.page';

describe('ComponentGalleryPage', () => {
  afterEach(() => {
    delete document.documentElement.dataset['platform'];
    history.replaceState(null, '', '/');
  });

  function withSearch(search: string): void {
    history.replaceState(null, '', `/${search}`);
  }

  it.each(['android', 'web'])('applies the %s platform from the query', (platform) => {
    withSearch(`?platform=${platform}`);
    TestBed.createComponent(ComponentGalleryPage);
    expect(document.documentElement.dataset['platform']).toBe(platform);
  });

  it('ignores an unknown platform', () => {
    withSearch('?platform=ios');
    TestBed.createComponent(ComponentGalleryPage);
    expect(document.documentElement.dataset['platform']).toBeUndefined();
  });

  it('toggles filter chips and passes axe', async () => {
    const fixture = TestBed.createComponent(ComponentGalleryPage);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const overdue = element.querySelectorAll<HTMLButtonElement>('button[pvChip]')[1];
    overdue?.click();
    await fixture.whenStable();
    expect(overdue?.getAttribute('aria-pressed')).toBe('true');
    await expectNoSeriousA11yViolations(element);
  });
});
