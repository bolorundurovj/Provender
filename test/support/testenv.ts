import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  ConnectionConfig,
  ConnectionSource,
} from '../../src/app/core/connection/connection-config';
import { ApiClient } from '../../src/app/api/core/api-client';
import { FetchHttpPort } from './fetch-http-port';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

interface TestEnvironmentFile {
  readonly grocyUrl: string;
  readonly grocyApiKey: string;
  readonly barcodeBuddyUrl?: string;
  readonly barcodeBuddyApiKey?: string;
}

function assertLocal(url: string): string {
  if (!LOCAL_HOSTS.has(new URL(url).hostname)) {
    throw new Error('Contract tests only run against the local disposable test environment.');
  }
  return url;
}

export function testConnection(): ConnectionConfig {
  const file = JSON.parse(
    readFileSync(resolve('test/.testenv.json'), 'utf8'),
  ) as TestEnvironmentFile;
  return {
    grocy: { baseUrl: assertLocal(file.grocyUrl), apiKey: file.grocyApiKey },
    barcodeBuddy:
      file.barcodeBuddyUrl && file.barcodeBuddyApiKey
        ? { baseUrl: assertLocal(file.barcodeBuddyUrl), apiKey: file.barcodeBuddyApiKey }
        : null,
  };
}

export function testClient(config: ConnectionConfig = testConnection()): ApiClient {
  const source: ConnectionSource = { current: () => Promise.resolve(config) };
  return new ApiClient(new FetchHttpPort(), source);
}
