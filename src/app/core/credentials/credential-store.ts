import { Injectable, computed, inject, signal } from '@angular/core';
import * as v from 'valibot';
import { DEPLOYMENT } from '../../platform/deployment';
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
  private readonly deployment = inject(DEPLOYMENT);
  private readonly storageKey = this.deployment.managed
    ? CONNECTION_KEY + '.' + this.deployment.scope
    : CONNECTION_KEY;
  private cached: ConnectionConfig | null | undefined;
  private readonly connectionState = signal<ConnectionConfig | null>(null);

  readonly connection = this.connectionState.asReadonly();
  readonly connected = computed(() => this.connectionState() !== null);

  async current(): Promise<ConnectionConfig | null> {
    if (this.cached === undefined) {
      this.remember(await this.load());
    }
    return this.cached ?? null;
  }

  async save(config: ConnectionConfig): Promise<void> {
    const valid = v.parse(connectionSchema, config);
    await this.store.set(this.storageKey, JSON.stringify(valid));
    this.remember(valid);
  }

  async signOut(): Promise<void> {
    await this.store.remove(this.storageKey);
    this.remember(null);
  }

  knownSecrets(): readonly string[] {
    const config = this.cached;
    if (!config) {
      return [];
    }
    return [config.grocy.apiKey, config.barcodeBuddy?.apiKey].filter(
      (secret): secret is string => typeof secret === 'string' && secret.length > 0,
    );
  }

  private remember(config: ConnectionConfig | null): void {
    this.cached = config;
    this.connectionState.set(config);
  }

  private async load(): Promise<ConnectionConfig | null> {
    let stored: string | null;
    try {
      stored = await this.store.get(this.storageKey);
    } catch {
      return null;
    }
    if (stored === null) {
      return null;
    }
    try {
      const parsed = v.safeParse(connectionSchema, JSON.parse(stored));
      if (
        parsed.success &&
        (!this.deployment.managed || parsed.output.grocy.baseUrl === this.deployment.origin)
      ) {
        return parsed.output;
      }
    } catch {
      return this.discard();
    }
    return this.discard();
  }

  private async discard(): Promise<null> {
    await this.store.remove(this.storageKey);
    return null;
  }
}
