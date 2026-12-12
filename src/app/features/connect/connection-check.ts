import * as v from 'valibot';
import { ApiClient } from '../../api/core/api-client';
import { getSystemInfo } from '../../api/grocy/system';
import { type HttpPort } from '../../platform/http/http-port';

export type CheckProblem = 'unreachable' | 'timeout' | 'not-grocy' | 'rejected' | 'forbidden';

export interface ConnectionCheck {
  readonly reachable: boolean;
  readonly keyAccepted: boolean;
  readonly version: string | null;
  readonly lookupPlugin: string | null | undefined;
  readonly problem: CheckProblem | null;
}

const configSchema = v.object({ STOCK_BARCODE_LOOKUP_PLUGIN: v.optional(v.string(), '') });

export function normaliseServerAddress(address: string): string {
  return address.trim().replace(/\/+$/, '');
}

export function isServerAddress(address: string): boolean {
  try {
    const url = new URL(address.trim());
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '';
  } catch {
    return false;
  }
}

export function lookupPluginName(pluginClass: string): string | null {
  const name = pluginClass.trim().replace(/BarcodeLookupPlugin$/, '');
  if (name === '') {
    return null;
  }
  return name.replace(/([a-z])([A-Z])/g, '$1 $2');
}

export async function checkConnection(
  http: HttpPort,
  serverAddress: string,
  apiKey: string,
): Promise<ConnectionCheck> {
  const client = new ApiClient(http, {
    current: () =>
      Promise.resolve({
        grocy: { baseUrl: normaliseServerAddress(serverAddress), apiKey: apiKey.trim() },
        barcodeBuddy: null,
      }),
  });
  const info = await client.request(getSystemInfo());
  if (!info.ok) {
    const kind = info.error.kind;
    const problem: CheckProblem =
      kind === 'Network' || kind === 'NotConnected' || kind === 'Cancelled'
        ? 'unreachable'
        : kind === 'Timeout'
          ? 'timeout'
          : kind === 'Unauthorized'
            ? 'rejected'
            : kind === 'Forbidden'
              ? 'forbidden'
              : 'not-grocy';
    return {
      reachable: problem !== 'unreachable' && problem !== 'timeout',
      keyAccepted: false,
      version: null,
      lookupPlugin: undefined,
      problem,
    };
  }
  const config = await client.request({
    service: 'grocy',
    method: 'GET',
    path: 'system/config',
    schema: configSchema,
  });
  return {
    reachable: true,
    keyAccepted: true,
    version: info.value.version,
    lookupPlugin: config.ok
      ? lookupPluginName(config.value.STOCK_BARCODE_LOOKUP_PLUGIN)
      : undefined,
    problem: null,
  };
}
