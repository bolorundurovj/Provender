import { Location, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { CONNECT_PATH } from '../../core/connection/require-connection.guard';
import { PageActions } from '../../core/navigation/page-actions.service';
import { PageTitle } from '../../core/navigation/page-title.service';
import { SYSTEM_BACK } from '../../platform/system/system-back';
import { UpdateService } from '../../platform/system/app-updates';
import { IconComponent } from '../../ui/icon/icon.component';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { ANDROID_MORE, ANDROID_TABS, FAB_PATHS } from '../navigation';
import { type NavBadge } from '../web/web-nav.component';
import { ShellStore } from '../shell.store';
import { ConnectionNoticeComponent } from '../../ui/connection/connection-notice.component';

const TAB_PATHS = new Set(ANDROID_TABS.map((tab) => tab.path));
const NO_BACK_PATHS = new Set([...TAB_PATHS, CONNECT_PATH]);
const MORE_PATHS = new Set(ANDROID_MORE.flatMap((section) => section.items.map((i) => i.path)));

function pathOf(url: string): string {
  return url.split(/[?#]/)[0] ?? '/';
}

@Component({
  selector: 'pv-android-shell',
  imports: [
    ConnectionNoticeComponent,NgTemplateOutlet, IconComponent, RouterLink],
  templateUrl: './android-shell.component.html',
  styleUrl: './android-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AndroidShellComponent {
  readonly badges = input<Readonly<Record<string, NavBadge>>>({});

  protected readonly shell = inject(ShellStore);
  protected readonly updates = inject(UpdateService);
  protected readonly title = inject(PageTitle).title;
  protected readonly pageActions = inject(PageActions).template;
  protected readonly tabs = ANDROID_TABS;
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly overlays = inject(OverlayService);
  private readonly systemBack = inject(SYSTEM_BACK);
  private readonly path = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => pathOf(this.router.url)),
    ),
    { initialValue: pathOf(this.router.url) },
  );

  protected readonly isDashboard = computed(() => this.path() === '/');
  protected readonly showFab = computed(
    () => FAB_PATHS.includes(this.path()) || this.path().startsWith('/locations/'),
  );
  protected readonly canGoBack = computed(() => !NO_BACK_PATHS.has(this.path()));
  protected readonly avatar = computed(() => this.shell.initials().charAt(0) || 'P');

  constructor() {
    const stop = this.systemBack.listen(() => {
      this.onSystemBack();
    });
    inject(DestroyRef).onDestroy(stop);
  }

  protected isTabActive(path: string): boolean {
    const current = this.path();
    if (current === '/meal-plan' || current.startsWith('/recipes/')) return path === '/recipes';
    if (path === '/more')
      return current === '/more' || MORE_PATHS.has(current) || current.startsWith('/locations/');
    return current === path;
  }

  protected back(): void {
    this.location.back();
  }

  // Android convention: close overlays and pages first, then return to the start tab,
  // and from the Dashboard send the app to the background instead of leaving it.
  private onSystemBack(): void {
    if (this.overlays.count() > 0 || this.canGoBack()) {
      this.location.back();
    } else if (!this.isDashboard() && this.path() !== CONNECT_PATH) {
      void this.router.navigateByUrl('/', { replaceUrl: true });
    } else {
      void this.systemBack.minimize();
    }
  }
}
