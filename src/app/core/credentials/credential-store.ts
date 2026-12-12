import { Injectable, inject, signal } from '@angular/core';
import * as v from 'valibot';
import { SECRET_STORE } from '../../platform/secure-storage/secret-store';
import { type ConnectionConfig, type ConnectionSource } from '../connection/connection-config';

export const CONNECTION_KEY = 'provender.connection';

const serviceSchema = v.object({
  baseUrl: v.string(),
  apiKey: v.pipe(v.string(), v.minLength(1)),
});

const connectionSchema = v.object({
  grocy: serviceSchema,
  barcodeBuddy: v.nullable(serviceSchema),
});

@Injectable({ providedIn: 'root' })
export class CredentialStore implements ConnectionSource {
  private readonly store = inject(SECRET_STORE);
  private cached: ConnectionConfig | null | undefined;
  private readonly connectedState = signal(false);

  readonly connected = this.connectedState.asReadonly();

  async current(): Promise<ConnectionConfig | null> {
    if (this.cached === undefined) {
      this.remember(await this.load());
    }
    return this.cached ?? null;
  }

  async save(config: ConnectionConfig): Promise<void> {
    const valid = v.parse(connectionSchema, config);
    await this.store.set(CONNECTION_KEY, JSON.stringify(valid));
    this.remember(valid);
  }

  async signOut(): Promise<void> {
    await this.store.remove(CONNECTION_KEY);
    this.remember(null);
  }

  knownSecrets(): readonly string[] {
    const config = this.cached;
    if (!config) {
      return [];
    }
    return [config.grocy.apiKey, config.barcodeBuddy?.apiKey].filter(
      (secret): secret is string => typeof secret === 'string',
    );
  }

  private remember(config: ConnectionConfig | null): void {
    this.cached = config;
    this.connectedState.set(config !== null);
  }

  private async load(): Promise<ConnectionConfig | null> {
    const stored = await this.store.get(CONNECTION_KEY);
    if (stored === null) {
      return null;
    }
    try {
      const parsed = v.safeParse(connectionSchema, JSON.parse(stored));
      if (parsed.success) {
        return parsed.output;
      }
    } catch {
      return this.discard();
    }
    return this.discard();
  }

  private async discard(): Promise<null> {
    await this.store.remove(CONNECTION_KEY);
    return null;
  }
}
