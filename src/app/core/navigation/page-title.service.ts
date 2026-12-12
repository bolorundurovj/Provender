import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { type ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

function deepestTitle(route: ActivatedRouteSnapshot): string {
  let current: ActivatedRouteSnapshot | null = route;
  let title = '';
  while (current) {
    if (typeof current.title === 'string') {
      title = current.title;
    }
    current = current.firstChild;
  }
  return title;
}

@Injectable({ providedIn: 'root' })
export class PageTitle {
  private readonly router = inject(Router);
  private readonly titleState = signal(deepestTitle(this.router.routerState.snapshot.root));

  readonly title = this.titleState.asReadonly();

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.titleState.set(deepestTitle(this.router.routerState.snapshot.root));
      });
  }
}
