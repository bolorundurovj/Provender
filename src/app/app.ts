import { NavigationBadges } from './shells/web/navigation-badges';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UI_PLATFORM } from './platform/platform';
import { AndroidShellComponent } from './shells/android/android-shell.component';
import { WebShellComponent } from './shells/web/web-shell.component';

@Component({
  selector: 'pv-root',
  imports: [AndroidShellComponent, RouterOutlet, WebShellComponent],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly badges = inject(NavigationBadges).android;
  protected readonly platform = inject(UI_PLATFORM);
}
