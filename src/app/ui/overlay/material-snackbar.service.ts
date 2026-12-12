import { Injectable, inject } from '@angular/core';
import { MatSnackBar, MatSnackBarConfig } from '@angular/material/snack-bar';
import { take } from 'rxjs';
import { SNACKBAR_DURATION_MS, type SnackbarOptions } from './snackbar.service';

@Injectable({ providedIn: 'root' })
export class MaterialSnackbarService {
  private readonly snackBar = inject(MatSnackBar);

  show(options: SnackbarOptions): void {
    const config = new MatSnackBarConfig();
    config.duration = SNACKBAR_DURATION_MS;
    config.politeness = 'polite';
    config.panelClass = 'pv-snackbar-android';
    const ref = this.snackBar.open(options.message, options.undo ? 'Undo' : undefined, config);
    const undo = options.undo;
    if (undo) {
      ref
        .onAction()
        .pipe(take(1))
        .subscribe(() => {
          undo();
        });
    }
  }

  dismiss(): void {
    this.snackBar.dismiss();
  }
}
