import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { ChipComponent } from '../../ui/chip/chip.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { JOURNAL_ICONS } from '../../ui/journal/journal-icons';
import { JOURNAL_FILTERS, JournalStore } from './journal.store';
import { Connectivity } from '../../core/connectivity/connectivity.service';

// Web board w-journal (table: Booking, When and who, Undo) and Android board a-journal (list).
@Component({
  selector: 'pv-journal-page',
  imports: [ButtonComponent, ChipComponent, IconComponent],
  templateUrl: './journal.page.html',
  styleUrl: './journal.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [JournalStore],
})
export class JournalPage {
  protected readonly online = inject(Connectivity).online;
  protected readonly journal = inject(JournalStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly filters = JOURNAL_FILTERS;
  protected readonly icons = JOURNAL_ICONS;

  constructor() {
    void this.journal.load();
  }
}
