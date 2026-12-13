import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SearchPanelComponent } from '../../ui/search/search-panel.component';

// Android board a-search: the search screen opened from the Dashboard search bar.
@Component({
  selector: 'pv-search-page',
  imports: [SearchPanelComponent],
  template: `<pv-search-panel />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchPage {}
