import { type ErrorHandler, Injectable, inject } from '@angular/core';
import { CredentialStore } from '../credentials/credential-store';
import { describeError, redact } from './redact';

@Injectable()
export class RedactingErrorHandler implements ErrorHandler {
  private readonly credentials = inject(CredentialStore);

  handleError(error: unknown): void {
    console.error(redact(describeError(error), this.credentials.knownSecrets()));
  }
}
