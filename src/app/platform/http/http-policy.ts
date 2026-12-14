import { Injectable, computed, inject, signal } from '@angular/core';
import { PREFERENCE_STORE } from '../storage/preference-store';

export type HttpPolicyMode = 'https-only' | 'local-only' | 'allow-all';
export type HttpBlockReason = 'https-only' | 'local-only';

export const HTTP_POLICY_KEY = 'provender.httpPolicy';

const SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+\-.]*:/;

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isLoopbackHost(url: string): boolean {
  const host = hostnameOf(url);
  if (host === null) return false;
  return host === 'localhost' || host === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(host);
}

export function isLocalHost(url: string): boolean {
  const host = hostnameOf(url);
  if (host === null) return false;
  if (host.startsWith('[')) return /^\[(?:f[cd]|fe[89ab])/i.test(host);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return /^(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01])|169\.254)\./.test(host);
  }
  return (
    host.endsWith('.local') ||
    host.endsWith('.lan') ||
    (!host.includes('.') && host !== 'localhost')
  );
}

export function isPrivateOrLocalUrl(url: string): boolean {
  return isLocalHost(url) || isLoopbackHost(url);
}

function parseMode(value: string | null): HttpPolicyMode {
  if (value === 'allow-all' || value === 'local-only' || value === 'https-only') {
    return value;
  }
  return 'https-only';
}

@Injectable({ providedIn: 'root' })
export class HttpPolicy {
  private readonly preferences = inject(PREFERENCE_STORE);
  private readonly current = signal<HttpPolicyMode>(
    parseMode(this.preferences.get(HTTP_POLICY_KEY)),
  );

  readonly mode = this.current.asReadonly();
  readonly httpAllowed = computed(() => this.current() !== 'https-only');

  setMode(mode: HttpPolicyMode): void {
    this.current.set(mode);
    this.preferences.set(HTTP_POLICY_KEY, mode);
  }

  setAllowHttp(allow: boolean): void {
    this.setMode(allow ? 'allow-all' : 'https-only');
  }

  blockReason(url: string): HttpBlockReason | null {
    const trimmed = url.trim();
    if (!SCHEME_PATTERN.test(trimmed)) {
      return null;
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return 'https-only';
    }
    if (parsed.protocol === 'https:') {
      return null;
    }
    if (parsed.protocol !== 'http:') {
      return 'https-only';
    }
    const mode = this.current();
    if (mode === 'allow-all') {
      return null;
    }
    if (mode === 'local-only') {
      return isPrivateOrLocalUrl(trimmed) ? null : 'local-only';
    }
    return 'https-only';
  }

  isAllowed(url: string): boolean {
    return this.blockReason(url) === null;
  }
}
