import {
  type ApplicationConfig,
  ErrorHandler,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { CONNECTION_SOURCE } from './core/connection/connection-config';
import { CredentialStore } from './core/credentials/credential-store';
import { RedactingErrorHandler } from './core/logging/redacting-error-handler';
import { CONFIRMER } from './core/notifications/confirmer';
import { NOTIFIER } from './core/notifications/notifier';
import { ThemeService } from './core/theme/theme.service';
import { provideHttp } from './platform/http/provide-http';
import { UI_PLATFORM } from './platform/platform';
import { ConfirmService } from './ui/overlay/confirm.service';
import { MaterialSnackbarService } from './ui/overlay/material-snackbar.service';
import { SnackbarService } from './ui/overlay/snackbar.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttp(),
    { provide: CONNECTION_SOURCE, useExisting: CredentialStore },
    { provide: ErrorHandler, useClass: RedactingErrorHandler },
    {
      provide: NOTIFIER,
      useFactory: () =>
        inject(UI_PLATFORM) === 'android'
          ? inject(MaterialSnackbarService)
          : inject(SnackbarService),
    },
    { provide: CONFIRMER, useExisting: ConfirmService },
    provideAppInitializer(() => {
      inject(ThemeService);
    }),
  ],
};
