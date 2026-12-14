import * as v from 'valibot';
import type { ConnectionSource, ServiceConnection } from '../../core/connection/connection-config';
import type { HttpBody, HttpMethod, HttpPort, HttpResponse } from '../../platform/http/http-port';
import {
  type ApiErrorContext,
  type ApiErrorDetail,
  type ApiResult,
  type ApiService,
  isNotFoundMessage,
  permissionFrom,
} from './api-error';

export const SLOW_REQUEST_MS = 8_000;
export const DEFAULT_TIMEOUT_MS = 30_000;
const NO_CONTENT = 204;

const API_KEY_HEADERS: Readonly<Record<ApiService, string>> = {
  grocy: 'GROCY-API-KEY',
  barcodeBuddy: 'BBUDDY-API-KEY',
};

export type QueryValue = string | number | readonly string[];

export interface ApiRequest<T> {
  readonly service: ApiService;
  readonly method: HttpMethod;
  readonly path: string;
  readonly schema: v.GenericSchema<unknown, T>;
  readonly query?: Readonly<Record<string, QueryValue>>;
  readonly body?: HttpBody;
  readonly signal?: AbortSignal;
  readonly binary?: boolean;
  readonly timeoutMs?: number;
  readonly onSlow?: () => void;
}

export interface ApiRequester {
  request<T>(request: ApiRequest<T>): Promise<ApiResult<T>>;
}

export interface ApiClientOptions {
  readonly onSlowCountChange?: (count: number) => void;
}

const grocyErrorSchema = v.object({ error_message: v.string() });

const barcodeBuddyEnvelopeSchema = v.object({
  data: v.unknown(),
  result: v.object({ result: v.string(), http_code: v.number() }),
});

export class ApiClient implements ApiRequester {
  private slowCount = 0;

  constructor(
    private readonly http: HttpPort,
    private readonly connection: ConnectionSource,
    private readonly options: ApiClientOptions = {},
  ) {}

  async request<T>(request: ApiRequest<T>): Promise<ApiResult<T>> {
    const context: ApiErrorContext = {
      service: request.service,
      method: request.method,
      path: request.path,
    };
    const fail = (detail: ApiErrorDetail): ApiResult<T> => ({
      ok: false,
      error: { ...detail, ...context },
    });

    const config = await this.connection.current();
    const target = request.service === 'grocy' ? config?.grocy : config?.barcodeBuddy;
    if (!target) {
      return fail({ kind: 'NotConnected' });
    }

    const timing = { slow: false };
    const slowTimer = setTimeout(() => {
      timing.slow = true;
      this.changeSlowCount(1);
      request.onSlow?.();
    }, SLOW_REQUEST_MS);

    try {
      const outcome = await this.http.send({
        method: request.method,
        url: buildUrl(target, request.path, request.query),
        headers: {
          Accept: request.binary ? '*/*' : 'application/json',
          [API_KEY_HEADERS[request.service]]: target.apiKey,
        },
        ...(request.binary ? { binary: true } : {}),
        timeoutMs: request.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        ...(request.body ? { body: request.body } : {}),
        ...(request.signal ? { signal: request.signal } : {}),
      });
      if (outcome.kind === 'network') {
        return fail({ kind: 'Network' });
      }
      if (outcome.kind === 'timeout') {
        return fail({ kind: 'Timeout' });
      }
      if (outcome.kind === 'cancelled') {
        return fail({ kind: 'Cancelled' });
      }
      return this.interpret(request, outcome.response, fail);
    } finally {
      clearTimeout(slowTimer);
      if (timing.slow) {
        this.changeSlowCount(-1);
      }
    }
  }

  private interpret<T>(
    request: ApiRequest<T>,
    response: HttpResponse,
    fail: (detail: ApiErrorDetail) => ApiResult<T>,
  ): ApiResult<T> {
    const parsed =
      request.binary && response.status === 200
        ? { kind: 'json' as const, value: response.body }
        : parseJson(response);
    if (response.status >= 200 && response.status < 300) {
      if (parsed.kind === 'invalid') {
        return fail({ kind: 'InvalidResponse', detail: parsed.detail });
      }
      let payload = parsed.value;
      if (request.service === 'barcodeBuddy') {
        const envelope = v.safeParse(barcodeBuddyEnvelopeSchema, payload);
        if (!envelope.success) {
          return fail({ kind: 'InvalidResponse', detail: issuesSummary(envelope.issues) });
        }
        payload = envelope.output.data;
      }
      const result = v.safeParse(request.schema, payload);
      return result.success
        ? { ok: true, value: result.output }
        : fail({ kind: 'InvalidResponse', detail: issuesSummary(result.issues) });
    }
    const message = parsed.kind === 'json' ? errorMessage(request.service, parsed.value) : null;
    return fail(errorDetail(response.status, message));
  }

  private changeSlowCount(delta: number): void {
    this.slowCount += delta;
    this.options.onSlowCountChange?.(this.slowCount);
  }
}

function errorDetail(status: number, message: string | null): ApiErrorDetail {
  if (status === 401) {
    return { kind: 'Unauthorized' };
  }
  if (status === 403) {
    const text = message ?? 'Permission missing';
    return { kind: 'Forbidden', message: text, permission: permissionFrom(text) };
  }
  if (status === 404) {
    return { kind: 'NotFound', message: message ?? 'Not found' };
  }
  if (status >= 400 && status < 500) {
    const text = message ?? `Request rejected with status ${String(status)}`;
    return isNotFoundMessage(text)
      ? { kind: 'NotFound', message: text }
      : { kind: 'Validation', message: text };
  }
  return { kind: 'ServerError', status, message };
}

function errorMessage(service: ApiService, body: unknown): string | null {
  if (service === 'grocy') {
    const result = v.safeParse(grocyErrorSchema, body);
    return result.success ? result.output.error_message : null;
  }
  const result = v.safeParse(barcodeBuddyEnvelopeSchema, body);
  return result.success ? result.output.result.result : null;
}

type ParsedBody =
  | { readonly kind: 'json'; readonly value: unknown }
  | { readonly kind: 'invalid'; readonly detail: string };

function parseJson(response: HttpResponse): ParsedBody {
  const isJson = response.contentType?.toLowerCase().includes('application/json') ?? false;
  if (response.body.trim() === '' && (isJson || response.status === NO_CONTENT)) {
    return { kind: 'json', value: null };
  }
  if (!isJson) {
    return {
      kind: 'invalid',
      detail: `Expected JSON, got ${response.contentType ?? 'no content type'}`,
    };
  }
  try {
    return { kind: 'json', value: JSON.parse(response.body) as unknown };
  } catch {
    return { kind: 'invalid', detail: 'Response body is not valid JSON' };
  }
}

function issuesSummary(issues: readonly v.BaseIssue<unknown>[]): string {
  return issues
    .slice(0, 5)
    .map((issue) => {
      const path = v.getDotPath(issue) ?? '(root)';
      return `${path}: ${issue.message}`;
    })
    .join('; ');
}

export function buildUrl(
  target: ServiceConnection,
  path: string,
  query?: Readonly<Record<string, QueryValue>>,
): string {
  const base = target.baseUrl.replace(/\/+$/, '');
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (Array.isArray(value)) {
      for (const item of value as readonly string[]) {
        params.append(key, item);
      }
    } else {
      params.append(key, String(value));
    }
  }
  const search = params.toString();
  return `${base}/api/${path.replace(/^\/+/, '')}${search ? `?${search}` : ''}`;
}
