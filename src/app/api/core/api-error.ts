import { type HttpMethod } from '../../platform/http/http-port';

export type ApiService = 'grocy' | 'barcodeBuddy';

export interface ApiErrorContext {
  readonly service: ApiService;
  readonly method: HttpMethod;
  readonly path: string;
}

export type ApiErrorDetail =
  | { readonly kind: 'NotConnected' }
  | { readonly kind: 'Unauthorized' }
  | { readonly kind: 'Forbidden'; readonly message: string; readonly permission: string | null }
  | { readonly kind: 'NotFound'; readonly message: string }
  | { readonly kind: 'Validation'; readonly message: string }
  | { readonly kind: 'Network' }
  | { readonly kind: 'Timeout' }
  | { readonly kind: 'Cancelled' }
  | { readonly kind: 'ServerError'; readonly status: number; readonly message: string | null }
  | { readonly kind: 'InvalidResponse'; readonly detail: string };

export type ApiError = ApiErrorDetail & ApiErrorContext;

export type ApiErrorKind = ApiErrorDetail['kind'];

export type ApiResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: ApiError };

const PERMISSION_PATTERN = /^Permission missing: (\w+)$/;

const NOT_FOUND_MESSAGES = [
  /^Product does not exist or is inactive$/,
  /^No product with barcode .+ found$/,
  /^Object not found$/,
];

export function permissionFrom(message: string): string | null {
  return PERMISSION_PATTERN.exec(message)?.[1] ?? null;
}

export function isNotFoundMessage(message: string): boolean {
  return NOT_FOUND_MESSAGES.some((pattern) => pattern.test(message));
}

export function describeApiError(error: ApiError): string {
  const where = `${error.method} ${error.path}`;
  switch (error.kind) {
    case 'Forbidden':
    case 'NotFound':
    case 'Validation':
      return `${error.kind} (${where}): ${error.message}`;
    case 'ServerError':
      return `ServerError ${String(error.status)} (${where})`;
    case 'InvalidResponse':
      return `InvalidResponse (${where}): ${error.detail}`;
    default:
      return `${error.kind} (${where})`;
  }
}
