import { NavigationBadges } from './navigation-badges';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, take } from 'rxjs';
import { OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';
import { WEB_NAVIGATION } from '../navigation';
import { WebNavComponent } from './web-nav.component';

@Component({
  selector: 'pv-nav-drawer',
  imports: [WebNavComponent],
  template: `<pv-web-nav [groups]="navigation" [badges]="badges()" [replaceUrl]="true" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavDrawerComponent {
  protected readonly navigation = WEB_NAVIGATION;
  protected readonly badges = inject(NavigationBadges).values;

  constructor() {
    const handle = inject<OverlayHandle>(OVERLAY_HANDLE);
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        take(1),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        handle.close();
      });
  }
}
