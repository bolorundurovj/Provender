import { TestBed } from '@angular/core/testing';
import { PageActions } from '../app/core/navigation/page-actions.service';

// Renders the actions a page handed to the shell, as the shell's header or app bar would.
export function renderPageActions(): { root: HTMLElement; destroy: () => void } {
  const template = TestBed.inject(PageActions).template();
  if (!template) throw new Error('the page shows no actions');
  const view = template.createEmbeddedView({});
  view.detectChanges();
  const root = document.createElement('div');
  root.append(...(view.rootNodes as Node[]));
  return {
    root,
    destroy: () => {
      view.destroy();
    },
  };
}
