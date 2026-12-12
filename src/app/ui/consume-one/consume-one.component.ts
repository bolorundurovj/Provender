import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button.component';
import { fieldId } from '../forms/field-ids';

@Component({
  selector: 'pv-consume-one',
  imports: [ButtonComponent],
  template: `<button
      type="button"
      pvButton="tonal"
      [disabled]="disabledReason() !== null || busy()"
      [attr.aria-busy]="busy() ? 'true' : null"
      [attr.aria-label]="label() + ' of ' + productName()"
      [attr.aria-describedby]="disabledReason() ? reasonId : null"
      [attr.title]="disabledReason()"
      (click)="consume.emit()"
    >
      {{ label() }}
    </button>
    @if (disabledReason(); as reason) {
      <span class="visually-hidden" [id]="reasonId">{{ reason }}</span>
    }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pv-consume-one' },
})
export class ConsumeOneComponent {
  readonly label = input('Consume 1');
  readonly productName = input.required<string>();
  readonly disabledReason = input<string | null>(null);
  readonly busy = input(false);
  readonly consume = output();
  protected readonly reasonId = fieldId('consume-reason');
}
