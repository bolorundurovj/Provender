import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Overlay, OverlayConfig, type OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { Injectable, inject } from '@angular/core';
import { SnackbarComponent } from './snackbar.component';

export const SNACKBAR_DURATION_MS = 6_000;

export interface SnackbarOptions {
  readonly message: string;
  readonly undo?: () => void;
}

@Injectable({ providedIn: 'root' })
export class SnackbarService {
  private readonly overlay = inject(Overlay);
  private readonly announcer = inject(LiveAnnouncer);
  private current: {
    readonly ref: OverlayRef;
    readonly timer: ReturnType<typeof setTimeout>;
  } | null = null;

  show(options: SnackbarOptions): void {
    this.dismiss();
    const config = new OverlayConfig();
    config.positionStrategy = this.overlay.position().global().bottom('0').centerHorizontally();
    const ref = this.overlay.create(config);
    const snackbar = ref.attach(new ComponentPortal(SnackbarComponent));
    snackbar.setInput('message', options.message);
    const undo = options.undo;
    if (undo) {
      snackbar.setInput('actionLabel', 'Undo');
      snackbar.instance.action.subscribe(() => {
        this.dismiss();
        undo();
      });
    }
    const timer = setTimeout(() => {
      this.dismiss();
    }, SNACKBAR_DURATION_MS);
    this.current = { ref, timer };
    void this.announcer.announce(options.message, 'polite');
  }

  dismiss(): void {
    if (!this.current) {
      return;
    }
    clearTimeout(this.current.timer);
    this.current.ref.dispose();
    this.current = null;
  }
}
