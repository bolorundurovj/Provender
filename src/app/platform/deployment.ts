import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';
import { UI_PLATFORM } from './platform';

interface WebDeployment {
  readonly managed: boolean;
  readonly origin: string;
  readonly scope: string;
  readonly url: string;
}

export const DEPLOYMENT = new InjectionToken<WebDeployment>('Web deployment', {
  providedIn: 'root',
  factory: () => deployment(inject(UI_PLATFORM) === 'web' ? inject(DOCUMENT) : null),
});

export function deployment(document: Document | null): WebDeployment {
  const data = document?.head.querySelector<HTMLMetaElement>(
    'meta[name="provender-deployment"]',
  )?.dataset;
  const url = data?.['url'] ?? '';
  return {
    url,
    managed: !!url,
    origin: url ? (document?.location.origin ?? '') : '',
    scope: data?.['scope'] ?? '',
  };
}
