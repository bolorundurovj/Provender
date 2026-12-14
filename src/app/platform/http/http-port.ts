export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type HttpBody =
  | { readonly type: 'file'; readonly value: string; readonly mime: string }
  | { readonly type: 'json'; readonly value: unknown }
  | { readonly type: 'form'; readonly value: Readonly<Record<string, string>> };

export interface HttpRequest {
  readonly method: HttpMethod;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: HttpBody;
  readonly binary?: boolean;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
}

export interface HttpResponse {
  readonly status: number;
  readonly contentType: string | null;
  readonly body: string;
}

export type HttpOutcome =
  | { readonly kind: 'response'; readonly response: HttpResponse }
  | { readonly kind: 'network' }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'cancelled' };

export interface HttpPort {
  send(request: HttpRequest): Promise<HttpOutcome>;
}

export const FORM_CONTENT_TYPE = 'application/x-www-form-urlencoded';
