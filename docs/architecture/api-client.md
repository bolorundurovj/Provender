# Decision: typed API client and response validation

Status: proposed (PROVE-17), awaiting owner acceptance.

## Context

Every Grocy and Barcode Buddy call must produce typed data or a typed error (C1, RK-4), work on the web behind the same-origin proxy and on Android without CORS (ADR 0006), keep the API key out of logs, and tell the user when a request is slow (States S2, N-PERF-1). Grocy's behaviour is recorded in [Grocy API](grocy-api.md) and [Barcode Buddy](barcode-buddy.md).

## Decision

- **Transport port.** `HttpPort` (`src/app/platform/http/http-port.ts`) sends one request and resolves to a response, `network`, `timeout` or `cancelled`; it never throws for HTTP statuses. `HTTP_PORT` selects `WebHttpAdapter` (Angular `HttpClient`, text responses) in the browser and `NativeHttpAdapter` (Capacitor's built-in `CapacitorHttp`, no extra plugin) under Capacitor.
- **Client core.** `ApiClient` (`src/app/api/core/api-client.ts`) is framework-free so contract tests run it in Node. It reads the connection from `CONNECTION_SOURCE` (implemented by the credential store, PROVE-24), adds `GROCY-API-KEY` or `BBUDDY-API-KEY`, builds `<baseUrl>/api/<path>`, unwraps Barcode Buddy's `{ data, result }` envelope and validates the payload. `Api` is the injectable wrapper used by features.
- **Validation library: valibot 1.5.0** (MIT, no dependencies, tree-shakeable functions, about 1-3 kB for our schemas versus about 13 kB for zod 4's full build). Each request carries its schema; schemas can transform Grocy fields into app models.
- **Results, not exceptions.** `request()` returns `ApiResult<T>`: `{ ok: true, value }` or `{ ok: false, error }`. Error kinds: `NotConnected`, `Unauthorized`, `Forbidden` (with the permission name), `NotFound`, `Validation` (Grocy `error_message`), `Network`, `Timeout`, `Cancelled`, `ServerError`, `InvalidResponse`. `Cancelled` and `NotConnected` are additions to the task's list: cancel is the S2 Cancel action and a missing connection is not a network failure.
- **Grocy quirks handled once.** Product and barcode "not found" arrive as 400 and map to `NotFound` by their known messages; a 2xx without JSON content (unknown routes return 200 HTML) is `InvalidResponse`; an empty body counts as `null` only for 204 or a JSON content type.
- **Slow requests.** After 8 s (`SLOW_REQUEST_MS`) the request's `onSlow` callback fires and `Api.slowRequests` increases; the request continues. Default timeout 30 s.
- **No secrets in errors.** Errors carry service, method, path and Grocy's message only, never headers or the base URL with credentials. `describeApiError` is the only text form for logs.

## Consequences

- Features never see `HttpClient` or raw JSON.
- Mutations that time out or are cancelled after sending are ambiguous; the transaction coordinator (PROVE-29) reconciles them, the client does not retry.
- Native HTTP on a device (body encoding, timeouts) needs the `needs:device` check when the connect screen lands (PROVE-25).
