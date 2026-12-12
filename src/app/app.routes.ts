import { isDevMode } from '@angular/core';
import { type Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'dev/tokens',
    canMatch: [() => isDevMode()],
    loadComponent: () =>
      import('./features/token-reference/token-reference.page').then((m) => m.TokenReferencePage),
  },
  {
    path: 'dev/components',
    canMatch: [() => isDevMode()],
    loadComponent: () =>
      import('./features/component-gallery/component-gallery.page').then(
        (m) => m.ComponentGalleryPage,
      ),
  },
  {
    path: 'dev/overlays',
    canMatch: [() => isDevMode()],
    loadComponent: () =>
      import('./features/overlay-gallery/overlay-gallery.page').then((m) => m.OverlayGalleryPage),
  },
];
