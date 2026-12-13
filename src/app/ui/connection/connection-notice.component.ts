import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { ConnectionState } from '../../core/connection/connection-state';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';
import { ButtonComponent } from '../button/button.component';

// States S2 and S3: rejected API key, unreachable server, offline banner with the time of the
// cached stock, and the notice for a booking Grocy has not answered for 8 seconds.
@Component({
  selector: 'pv-connection-notice',
  imports: [ButtonComponent],
  templateUrl: './connection-notice.component.html',
  styleUrl: './connection-notice.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionNoticeComponent {
  private readonly router = inject(Router);
  private readonly coordinator = inject(TransactionCoordinator);
  protected readonly connection = inject(ConnectionState);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  // The connect page is where a new key is entered, so the notices stay out of its way.
  protected readonly notice = computed(() =>
    this.url().startsWith('/connect') ? null : this.connection.notice(),
  );
  protected readonly slow = this.coordinator.slow;

  protected async enterKey(): Promise<void> {
    await this.router.navigate(['/connect']);
  }

  protected cancelSlow(): void {
    for (const booking of this.slow()) {
      this.coordinator.cancel(booking.id);
    }
  }
}
