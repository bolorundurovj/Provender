import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'pv-placeholder-page',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pv-placeholder-page' },
})
export class PlaceholderPage {}
