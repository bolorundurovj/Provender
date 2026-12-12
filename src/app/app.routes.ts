import { isDevMode } from '@angular/core';
import { type Routes } from '@angular/router';
import { requireConnection } from './core/connection/require-connection.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [requireConnection], children: [] },
  {
    path: 'connect',
    title: 'Grocy server',
    loadComponent: () => import('./features/connect/connect.page').then((m) => m.ConnectPage),
  },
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
