import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button.component';
import { IconComponent } from '../icon/icon.component';

// States S3: a booking that Grocy did not save, shown in place of the product's row.
@Component({
  selector: 'pv-failed-booking',
  imports: [ButtonComponent, IconComponent],
  template: `<div class="failed__head">
      <span class="failed__tile"><pv-icon name="stock" /></span>
      <span class="failed__text">
        <span class="failed__name">{{ name() }}</span>
        <span class="failed__problem">“{{ label() }}” was not saved</span>
      </span>
    </div>
    <div class="failed__actions">
      <button type="button" pvButton [disabled]="busy()" (click)="retry.emit()">Retry</button>
      <button type="button" pvButton="outlined" [disabled]="busy()" (click)="discard.emit()">
        Discard
      </button>
    </div>`,
  styleUrl: './failed-booking.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', '[attr.aria-label]': 'name() + ", not saved"' },
})
export class FailedBookingComponent {
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly busy = input(false);
  readonly retry = output();
  readonly discard = output();
}
