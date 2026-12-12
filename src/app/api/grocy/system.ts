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
