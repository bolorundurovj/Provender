import { InjectionToken } from '@angular/core';

export interface ServiceConnection {
  readonly baseUrl: string;
  readonly apiKey: string;
}

export interface ConnectionConfig {
  readonly grocy: ServiceConnection;
  readonly barcodeBuddy: ServiceConnection | null;
}

export interface ConnectionSource {
  current(): Promise<ConnectionConfig | null>;
}

export const CONNECTION_SOURCE = new InjectionToken<ConnectionSource>('ConnectionSource');
