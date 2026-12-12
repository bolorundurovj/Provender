import { isDevMode } from '@angular/core';
import { type Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'dev/tokens',
    canMatch: [() => isDevMode()],
    loadComponent: () =>
      import('./features/token-reference/token-reference.page').then((m) => m.TokenReferencePage),
  },
];
