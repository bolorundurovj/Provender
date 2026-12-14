import { inject, Injectable, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { type Profile, saveUser } from '../../api/grocy/accounts';
import { AccountSession } from '../../core/account/account-session';
import { NOTIFIER } from '../../core/notifications/notifier';
@Injectable()
export class AccountStore {
  readonly session = inject(AccountSession);
  private readonly api = inject(Api);
  private readonly notice = inject(NOTIFIER);
  readonly saving = signal(false);
  readonly error = signal('');
  async save(data: Profile): Promise<void> {
    const user = this.session.user();
    if (!user || this.saving() || !data.username.trim()) return;
    this.error.set('');
    this.saving.set(true);
    try {
      const result = await this.api.request(saveUser(data, user, null));
      if (!result.ok) {
        this.error.set(
          result.error.kind === 'Forbidden'
            ? 'You do not have permission to edit this profile.'
            : result.error.kind === 'Validation'
              ? 'Check the username and try again.'
              : 'Could not save profile. Try again.',
        );
        return;
      }
      this.notice.show({ message: 'Profile saved' });
      await this.session.refresh();
    } finally {
      this.saving.set(false);
    }
  }
}
