import { ChangeDetectionStrategy, Component, Injectable, inject } from '@angular/core';
import { OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';
import { OverlayService } from '../overlay/overlay.service';
import { SearchPanelComponent } from './search-panel.component';

@Component({
  selector: 'pv-search-palette',
  imports: [SearchPanelComponent],
  template: `<pv-search-panel [palette]="true" (done)="handle.close()" />`,
  styles: ':host { display: flex; flex-direction: column; min-height: 0; }',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchPaletteComponent {
  protected readonly handle = inject<OverlayHandle>(OVERLAY_HANDLE);
}

// Web board w-palette: opened with Ctrl K or Cmd K from any page; Esc closes it and focus
// returns to where it was.
@Injectable({ providedIn: 'root' })
export class SearchPalette {
  private readonly overlays = inject(OverlayService);
  private handle: OverlayHandle | null = null;

  open(trigger: HTMLElement | null = null): void {
    if (this.handle) return;
    const handle = this.overlays.open(SearchPaletteComponent, {
      kind: 'palette',
      label: 'Search',
      trigger,
    });
    this.handle = handle;
    void handle.closed.then(() => {
      this.handle = null;
    });
  }
}
