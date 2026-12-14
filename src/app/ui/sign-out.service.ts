import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { CredentialStore } from '../core/credentials/credential-store';
import { CONNECT_PATH } from '../core/connection/require-connection.guard';
import { ConfirmService } from './overlay/confirm.service';
@Injectable({ providedIn: 'root' })
export class SignOutService {
  private readonly credentials = inject(CredentialStore);
  private readonly router = inject(Router);
  private readonly confirmation = inject(ConfirmService);
  async signOut(): Promise<void> {
    const confirmed = await this.confirmation.confirm({
      title: 'Sign out of this device?',
      body: 'The Grocy server address and API key are removed from this device. Your data in Grocy is not affected.',
      confirmLabel: 'Sign out',
    });
    if (!confirmed) {
      return;
    }
    await this.credentials.signOut();
    await this.router.navigateByUrl(CONNECT_PATH);
  }
}
