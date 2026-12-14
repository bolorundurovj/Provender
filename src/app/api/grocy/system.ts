import * as v from 'valibot';
import { type ApiRequest } from '../core/api-client';

export interface GrocySystemInfo {
  readonly version: string;
  readonly releaseDate: string;
}

export const systemInfoSchema = v.pipe(
  v.object({
    grocy_version: v.object({ Version: v.string(), ReleaseDate: v.string() }),
  }),
  v.transform((info): GrocySystemInfo => ({
    version: info.grocy_version.Version,
    releaseDate: info.grocy_version.ReleaseDate,
  })),
);

export function getSystemInfo(): ApiRequest<GrocySystemInfo> {
  return { service: 'grocy', method: 'GET', path: 'system/info', schema: systemInfoSchema };
}

export interface GrocyConfig {
  readonly currency: string | null;
  readonly barcodeLookupPlugin: string;
}

export const systemConfigSchema = v.pipe(
  v.object({
    CURRENCY: v.optional(v.string(), ''),
    STOCK_BARCODE_LOOKUP_PLUGIN: v.optional(v.string(), ''),
  }),
  v.transform((config): GrocyConfig => ({
    currency: /^[A-Z]{3}$/.test(config.CURRENCY) ? config.CURRENCY : null,
    barcodeLookupPlugin: config.STOCK_BARCODE_LOOKUP_PLUGIN,
  })),
);

export function getSystemConfig(): ApiRequest<GrocyConfig> {
  return { service: 'grocy', method: 'GET', path: 'system/config', schema: systemConfigSchema };
}

export function lookupPluginName(pluginClass: string): string | null {
  const name = pluginClass.trim().replace(/BarcodeLookupPlugin$/, '');
  if (name === '') {
    return null;
  }
  return name.replace(/([a-z])([A-Z])/g, '$1 $2');
}
