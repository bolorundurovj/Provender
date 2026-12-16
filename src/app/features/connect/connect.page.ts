import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { LogoComponent } from '../../ui/logo/logo.component';
import { SnackbarService } from '../../ui/overlay/snackbar.service';
import { ConnectStore } from './connect.store';

export const SCAN_QR_ENABLED = false;

@Component({
  selector: 'pv-connect-page',
  imports: [ButtonComponent, IconComponent, LogoComponent],
  templateUrl: './connect.page.html',
  styleUrl: './connect.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ConnectStore],
})
export class ConnectPage {
  protected readonly store = inject(ConnectStore);
  protected readonly scanQrEnabled = SCAN_QR_ENABLED;
  private readonly router = inject(Router);
  private readonly snackbar = inject(SnackbarService);

  protected onAddress(event: Event): void {
    if (!this.store.deployment.managed && event.target instanceof HTMLInputElement) {
      this.store.address.set(event.target.value);
    }
  }

  protected onKey(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.store.apiKey.set(event.target.value);
    }
  }

  protected onAllowHttp(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.store.setAllowHttp(event.target.checked);
    }
  }

  protected async save(): Promise<void> {
    if (await this.store.save()) {
      const host = this.store
        .address()
        .replace(/^https?:\/\//, '')
        .replace(/\/+$/, '');
      this.snackbar.show({ message: `Connected to ${host}` });
      await this.router.navigateByUrl('/');
    }
  }
}
