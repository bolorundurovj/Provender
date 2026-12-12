import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { CONNECTION_SOURCE } from './connection-config';

export const CONNECT_PATH = '/connect';

export const requireConnection: CanActivateFn = async () => {
  const source = inject(CONNECTION_SOURCE);
  const router = inject(Router);
  return (await source.current()) ? true : router.parseUrl(CONNECT_PATH);
};
