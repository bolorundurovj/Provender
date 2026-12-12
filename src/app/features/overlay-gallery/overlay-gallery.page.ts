import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ButtonComponent } from '../../ui/button/button.component';
import { ConfirmService } from '../../ui/overlay/confirm.service';
import { type OverlayKind } from '../../ui/overlay/overlay-ref';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { SnackbarService } from '../../ui/overlay/snackbar.service';
import { SamplePanelComponent } from './sample-panel.component';

@Component({
  selector: 'pv-overlay-gallery',
  imports: [ButtonComponent],
  template: `<main class="gallery">
    <h1 class="gallery__title">Overlays</h1>
    <div class="gallery__row">
      @for (kind of kinds; track kind) {
        <button type="button" pvButton="tonal" (click)="open(kind, $event)">Open {{ kind }}</button>
      }
      <button type="button" pvButton="outlined" (click)="confirmDelete()">Delete location</button>
      <button type="button" pvButton="outlined" (click)="consume()">Consume 1</button>
    </div>
    <p class="gallery__status" aria-live="polite">{{ status() }}</p>
  </main>`,
  styleUrl: './overlay-gallery.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OverlayGalleryPage {
  protected readonly kinds: readonly OverlayKind[] = [
    'drawer',
    'wide-drawer',
    'menu',
    'dialog',
    'sheet',
    'fullscreen',
  ];
  protected readonly status = signal('');
  private readonly overlays = inject(OverlayService);
  private readonly confirmation = inject(ConfirmService);
  private readonly snackbar = inject(SnackbarService);
  private undoCount = 0;

  constructor() {
    const document = inject(DOCUMENT);
    const platform = new URLSearchParams(document.location.search).get('platform');
    if (platform === 'android' || platform === 'web') {
      document.documentElement.dataset['platform'] = platform;
    }
  }

  protected open(kind: OverlayKind, event: Event): void {
    const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    this.overlays.open(SamplePanelComponent, {
      kind,
      label: `Sample ${kind}`,
      data: `Sample ${kind}`,
      trigger,
    });
  }

  protected async confirmDelete(): Promise<void> {
    const confirmed = await this.confirmation.confirm({
      title: 'Delete location Cellar?',
      body: '3 products use Cellar as their default location.',
      confirmLabel: 'Delete',
    });
    this.status.set(confirmed ? 'Deleted' : 'Kept');
  }

  protected consume(): void {
    this.snackbar.show({
      message: 'Consumed 1 Pot of Greek yoghurt',
      undo: () => {
        this.undoCount += 1;
        this.status.set(`Undone ${String(this.undoCount)}`);
      },
    });
  }
}
