import { HomeName } from '../../core/connection/home-name';
import { NavigationBadges } from './navigation-badges';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { PageActions } from '../../core/navigation/page-actions.service';
import { PageTitle } from '../../core/navigation/page-title.service';
import { type ThemePreference, ThemeService } from '../../core/theme/theme.service';
import { UpdateService } from '../../platform/system/app-updates';
import { SegmentedComponent } from '../../ui/forms/segmented.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { LogoComponent } from '../../ui/logo/logo.component';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { WEB_NAVIGATION } from '../navigation';
import { ShellStore } from '../shell.store';
import { NavDrawerComponent } from './nav-drawer.component';
import { type UserMenuChoice, UserMenuComponent } from './user-menu.component';
import { WebNavComponent } from './web-nav.component';
import { SearchPalette } from '../../ui/search/search-palette';
import { ConnectionNoticeComponent } from '../../ui/connection/connection-notice.component';

const MENU_ROUTES: Readonly<Record<Exclude<UserMenuChoice, 'sign-out'>, string>> = {
  account: '/account',
  users: '/users',
  settings: '/settings',
};

@Component({
  selector: 'pv-web-shell',
  imports: [
    ConnectionNoticeComponent,
    NgTemplateOutlet,
    IconComponent,
    LogoComponent,
    ReactiveFormsModule,
    RouterLink,
    SegmentedComponent,
    WebNavComponent,
  ],
  templateUrl: './web-shell.component.html',
  styleUrl: './web-shell.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onShortcut($event)' },
})
export class WebShellComponent {
  protected readonly home = inject(HomeName);
  protected readonly shell = inject(ShellStore);
  protected readonly title = inject(PageTitle).title;
  protected readonly pageActions = inject(PageActions).template;
  protected readonly pageHeader = inject(PageActions).header;
  protected readonly navigation = WEB_NAVIGATION;
  protected readonly badges = inject(NavigationBadges).values;
  protected readonly updates = inject(UpdateService);
  protected readonly themes: readonly { value: ThemePreference; label: string }[] = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'System' },
  ];
  private readonly themeService = inject(ThemeService);
  protected readonly theme = new FormControl<ThemePreference | null>(
    this.themeService.preference(),
  );
  private readonly overlays = inject(OverlayService);
  private readonly router = inject(Router);
  private readonly palette = inject(SearchPalette);

  constructor() {
    effect(() => {
      this.theme.setValue(this.themeService.preference(), { emitEvent: false });
    });
    this.theme.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((value) => {
      if (value) {
        this.themeService.setPreference(value);
      }
    });
  }

  protected openNavigation(event: Event): void {
    this.overlays.open(NavDrawerComponent, {
      kind: 'nav-drawer',
      label: 'Main menu',
      trigger: event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    });
  }

  protected async openAccountMenu(event: Event): Promise<void> {
    const handle = this.overlays.open<UserMenuChoice>(UserMenuComponent, {
      kind: 'menu',
      label: 'Account',
      trigger: event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    });
    const choice = await handle.closed;
    if (choice === 'sign-out') {
      await this.shell.signOut();
    } else if (choice) {
      await this.router.navigateByUrl(MENU_ROUTES[choice]);
    }
  }

  protected openSearch(event: Event): void {
    this.palette.open(event.currentTarget instanceof HTMLElement ? event.currentTarget : null);
  }

  protected onShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.palette.open(
        document.activeElement instanceof HTMLElement ? document.activeElement : null,
      );
    }
  }
}
