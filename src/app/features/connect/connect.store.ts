import { DEPLOYMENT } from '../../platform/deployment';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CredentialStore } from '../../core/credentials/credential-store';
import { HttpPolicy } from '../../platform/http/http-policy';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { type IconName } from '../../ui/icon/icons';
import {
  type ConnectionCheck,
  checkConnection,
  isServerAddress,
  normaliseServerAddress,
} from './connection-check';

export const INVALID_ADDRESS_MESSAGE =
  "That isn't a web address. Try something like http://192.168.1.20:9283";
export const HTTP_DISABLED_MESSAGE =
  'Plain HTTP is disabled. Enable Allow HTTP connections below, or use https://.';
export const HTTP_LOCAL_ONLY_MESSAGE =
  'Plain HTTP is restricted to local network addresses in Settings. Enable Allow HTTP connections below, or use https://.';

export interface CheckLine {
  readonly text: string;
  readonly detail?: string;
  readonly state: 'ok' | 'failed' | 'warning';
  readonly icon: IconName;
}

function hostOf(address: string): string {
  try {
    return new URL(address).host;
  } catch {
    return address;
  }
}

export function checkLines(check: ConnectionCheck, address: string): readonly CheckLine[] {
  if (!check.reachable) {
    return [
      {
        text: `Can't reach ${hostOf(address)}`,
        detail:
          check.problem === 'timeout'
            ? 'Grocy did not respond in time. Check that this device is on your home network or VPN.'
            : 'Check that this device is on your home network or VPN.',
        state: 'failed',
        icon: 'close',
      },
    ];
  }
  const lines: CheckLine[] = [{ text: 'Server reachable', state: 'ok', icon: 'check' }];
  if (check.problem === 'not-grocy') {
    lines.push({ text: 'No Grocy server found at this address', state: 'failed', icon: 'close' });
    return lines;
  }
  if (check.problem === 'rejected') {
    lines.push({
      text: 'API key rejected (401). Check that it was copied completely.',
      state: 'failed',
      icon: 'close',
    });
    return lines;
  }
  if (check.problem === 'forbidden') {
    lines.push({
      text: 'API key accepted, but this user may not read system information.',
      state: 'failed',
      icon: 'close',
    });
    return lines;
  }
  lines.push({ text: `Grocy ${check.version ?? ''} found`, state: 'ok', icon: 'check' });
  lines.push({ text: 'API key accepted', state: 'ok', icon: 'check' });
  if (check.lookupPlugin === null) {
    lines.push({
      text: 'No barcode lookup plugin configured in Grocy',
      state: 'warning',
      icon: 'warn',
    });
  } else if (check.lookupPlugin !== undefined) {
    lines.push({
      text: `Barcode lookup plugin: ${check.lookupPlugin}`,
      state: 'ok',
      icon: 'check',
    });
  }
  return lines;
}

@Injectable()
export class ConnectStore {
  readonly deployment = inject(DEPLOYMENT);
  private readonly http = inject(HTTP_PORT);
  private readonly credentials = inject(CredentialStore);
  readonly httpPolicy = inject(HttpPolicy);
  private readonly checked = signal<{
    address: string;
    key: string;
    result: ConnectionCheck;
  } | null>(null);

  readonly address = signal(this.deployment.origin);
  readonly apiKey = signal('');
  readonly testing = signal(false);
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly touchedAddress = signal(false);

  readonly allowAllHttp = computed(() => this.httpPolicy.mode() === 'allow-all');
  readonly addressError = computed(() => {
    const raw = this.address();
    if (!isServerAddress(raw)) {
      return this.touchedAddress() ? INVALID_ADDRESS_MESSAGE : null;
    }
    const blocked = this.httpPolicy.blockReason(normaliseServerAddress(raw));
    if (blocked === 'https-only') {
      return HTTP_DISABLED_MESSAGE;
    }
    if (blocked === 'local-only') {
      return HTTP_LOCAL_ONLY_MESSAGE;
    }
    return null;
  });
  readonly result = computed(() => {
    const checked = this.checked();
    return checked?.address === this.address() && checked.key === this.apiKey()
      ? checked.result
      : null;
  });
  readonly lines = computed<readonly CheckLine[]>(() => {
    const result = this.result();
    if (this.deployment.managed && result && !result.keyAccepted) {
      if (result.problem === 'not-grocy' || !result.reachable) {
        return [
          {
            text: 'Cannot connect to Grocy. Check the server connection and try again.',
            state: 'failed',
            icon: 'close',
          },
        ];
      }
    }
    return result ? checkLines(result, this.address()) : [];
  });
  readonly canTest = computed(() => {
    const raw = this.address();
    return (
      isServerAddress(raw) &&
      this.httpPolicy.isAllowed(normaliseServerAddress(raw)) &&
      this.apiKey().trim() !== '' &&
      !this.testing()
    );
  });
  readonly canSave = computed(
    () =>
      this.result()?.keyAccepted === true &&
      this.httpPolicy.isAllowed(normaliseServerAddress(this.address())) &&
      !this.saving(),
  );

  setAllowHttp(allow: boolean): void {
    this.httpPolicy.setAllowHttp(allow);
    this.checked.set(null);
  }

  async test(): Promise<void> {
    this.touchedAddress.set(true);
    if (!this.canTest()) {
      return;
    }
    const address = this.address();
    const key = this.apiKey();
    this.testing.set(true);
    try {
      const result = await checkConnection(this.http, address, key);
      this.checked.set({ address, key, result });
    } finally {
      this.testing.set(false);
    }
  }

  async save(): Promise<boolean> {
    if (!this.canSave()) {
      return false;
    }
    this.saving.set(true);
    this.saveError.set(null);
    try {
      await this.credentials.save({
        grocy: { baseUrl: normaliseServerAddress(this.address()), apiKey: this.apiKey().trim() },
        barcodeBuddy: null,
      });
      return true;
    } catch {
      this.saveError.set('The connection could not be saved on this device. Try again.');
      return false;
    } finally {
      this.saving.set(false);
    }
  }
}
