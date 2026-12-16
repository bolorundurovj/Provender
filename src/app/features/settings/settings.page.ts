import { DEPLOYMENT } from '../../platform/deployment';
import { ScanPreferences } from '../../platform/scanner/scan-preferences';
import { AccountSession } from '../../core/account/account-session';
import { HomeName } from '../../core/connection/home-name';
import { ChangeDetectionStrategy, Component, inject, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AsyncPipe } from '@angular/common';
import { UI_PLATFORM } from '../../platform/platform';
import { APP_VERSION } from '../../platform/system/app-version';
import { UpdateService } from '../../platform/system/app-updates';
import { ThemeService } from '../../core/theme/theme.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { SettingsStore } from './settings.store';

@Component({
  selector: 'pv-settings',
  providers: [SettingsStore],
  imports: [RouterLink, AsyncPipe, ButtonComponent, IconComponent],
  templateUrl: './settings.page.html',
  styleUrl: './settings.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
  readonly deployment = inject(DEPLOYMENT);
  protected readonly scanner = inject(ScanPreferences);
  protected readonly updates = inject(UpdateService);
  protected readonly admin = inject(AccountSession).admin;
  protected readonly home = inject(HomeName);
  protected readonly store = inject(SettingsStore);
  protected readonly theme = inject(ThemeService);
  protected readonly version = inject(APP_VERSION);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly initials = computed(() =>
    this.store.user()?.displayName.slice(0, 2).toLocaleUpperCase(),
  );
  protected readonly themes = [
    { id: 'system', label: 'System default' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
  ] as const;
  protected readonly httpOptions = [
    {
      id: 'https-only',
      label: 'HTTPS only',
      detail: 'Require encrypted HTTPS connections',
    },
    {
      id: 'local-only',
      label: 'Local network only',
      detail: 'Allow HTTP only on private LAN addresses',
    },
    {
      id: 'allow-all',
      label: 'Allow all HTTP',
      detail: 'Allow unencrypted HTTP to any IP address or host',
    },
  ] as const;
  constructor() {
    void this.store.load();
  }
}
