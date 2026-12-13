import { InjectionToken } from '@angular/core';

export interface Confirmation {
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly destructive?: boolean;
}

// Asks the user to confirm or cancel; the ui layer shows it as an alert dialog.
export interface Confirmer {
  confirm(confirmation: Confirmation): Promise<boolean>;
}

export const CONFIRMER = new InjectionToken<Confirmer>('Confirmer');
