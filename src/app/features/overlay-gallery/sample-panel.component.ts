import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '../../ui/button/button.component';
import { TextFieldComponent } from '../../ui/forms/text-field.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';
import { OverlayService } from '../../ui/overlay/overlay.service';

@Component({
  selector: 'pv-sample-panel',
  imports: [ButtonComponent, ReactiveFormsModule, TextFieldComponent],
  template: `<div class="sample">
    <h2 class="sample__title">{{ title }}</h2>
    <pv-text-field label="Name" [formControl]="name" />
    <div class="sample__actions">
      <button type="button" pvButton="outlined" (click)="openNested()">Open nested dialog</button>
      <button type="button" pvButton (click)="handle.close()">Close</button>
    </div>
  </div>`,
  styleUrl: './sample-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SamplePanelComponent {
  protected readonly handle = inject<OverlayHandle>(OVERLAY_HANDLE);
  protected readonly title = inject<string>(OVERLAY_DATA);
  protected readonly name = new FormControl('', { nonNullable: true });
  private readonly overlays = inject(OverlayService);

  protected openNested(): void {
    this.overlays.open(SamplePanelComponent, {
      kind: 'dialog',
      label: 'New store',
      data: 'New store',
    });
  }
}
