import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { CONNECT_PATH } from '../../core/connection/require-connection.guard';
import { PageTitle } from '../../core/navigation/page-title.service';
import { IconComponent } from '../../ui/icon/icon.component';
import { ANDROID_MORE, ANDROID_TABS, FAB_PATHS } from '../navigation';
import { type NavBadge } from '../web/web-nav.component';
import { ShellStore } from '../shell.store';

const TAB_PATHS = new Set(ANDROID_TABS.map((tab) => tab.path));
const NO_BACK_PATHS = new Set([...TAB_PATHS, CONNECT_PATH]);
const MORE_PATHS = new Set(ANDROID_MORE.flatMap((section) => section.items.map((i) => i.path)));

function pathOf(url: string): string {
  return url.split(/[?#]/)[0] ?? '/';
}

@Component({
  selector: 'pv-android-shell',
  imports: [IconComponent, RouterLink],
  templateUrl: './android-shell.component.html',
  styleUrl: './android-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AndroidShellComponent {
  readonly badges = input<Readonly<Record<string, NavBadge>>>({});

  protected readonly shell = inject(ShellStore);
  protected readonly title = inject(PageTitle).title;
  protected readonly tabs = ANDROID_TABS;
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly path = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => pathOf(this.router.url)),
    ),
    { initialValue: pathOf(this.router.url) },
  );

  protected readonly isDashboard = computed(() => this.path() === '/');
  protected readonly showFab = computed(() => FAB_PATHS.includes(this.path()));
  protected readonly canGoBack = computed(() => !NO_BACK_PATHS.has(this.path()));
  protected readonly avatar = computed(() => this.shell.initials().charAt(0) || 'P');

  protected isTabActive(path: string): boolean {
    const current = this.path();
    if (path === '/more') {
      return current === '/more' || MORE_PATHS.has(current);
    }
    return current === path;
  }

  protected back(): void {
    this.location.back();
  }
}
