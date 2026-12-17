export type RecipePageFetchResult =
  | { readonly status: 'ok'; readonly html: string; readonly finalUrl: string }
  | { readonly status: 'blocked' }
  | { readonly status: 'error' };

export type PublicFetchMode = 'direct' | 'proxy';

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8000;

export function isPublicRecipeUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (host === 'localhost' || host === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(host)) return false;
    if (host.startsWith('[')) return !/^\[(?:f[cd]|fe[89ab])/i.test(host);
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return !/^(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01])|169\.254)\./.test(host);
    }
    return !(host.endsWith('.local') || host.endsWith('.lan') || !host.includes('.'));
  } catch {
    return false;
  }
}

// Same-origin proxy avoids browser CORS; the service applies the same public-URL rules.
export function publicFetchUrl(raw: string, mode: PublicFetchMode): string {
  const trimmed = raw.trim();
  return mode === 'proxy' ? '/recipe-fetch?u=' + encodeURIComponent(trimmed) : trimmed;
}

function requestInit(signal?: AbortSignal): RequestInit {
  return {
    method: 'GET',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    headers: { Accept: 'text/html,application/xhtml+xml' },
    signal: signal ?? AbortSignal.timeout(TIMEOUT_MS),
  };
}

function requestTarget(raw: string, mode: PublicFetchMode): string | URL {
  return mode === 'proxy' ? publicFetchUrl(raw, mode) : new URL(raw.trim());
}

async function readText(response: Response): Promise<string | null> {
  const length = Number(response.headers.get('Content-Length'));
  if (Number.isFinite(length) && length > MAX_BYTES) return null;
  const text = await response.text();
  return text.length > MAX_BYTES ? null : text;
}

// External page fetch. Never sends Grocy headers, cookies or ambient auth.
export async function fetchRecipePage(
  raw: string,
  options: { readonly mode?: PublicFetchMode; readonly signal?: AbortSignal } = {},
): Promise<RecipePageFetchResult> {
  const mode = options.mode ?? 'direct';
  if (!isPublicRecipeUrl(raw)) {
    return { status: 'blocked' };
  }
  try {
    const response = await fetch(requestTarget(raw, mode), requestInit(options.signal));
    if (!response.ok) return { status: 'error' };
    const type = response.headers.get('Content-Type') ?? '';
    if (type && !type.includes('html') && !type.includes('xml') && !type.includes('text/plain')) {
      return { status: 'error' };
    }
    const html = await readText(response);
    if (html === null) return { status: 'error' };
    const finalUrl =
      mode === 'proxy'
        ? (response.headers.get('X-Recipe-Fetch-Url') ?? raw.trim())
        : response.url || raw.trim();
    return { status: 'ok', html, finalUrl };
  } catch (error) {
    if (options.signal?.aborted) return { status: 'error' };
    if (error instanceof Error && error.name === 'AbortError') return { status: 'error' };
    return { status: 'error' };
  }
}

export async function fetchPublicImage(
  raw: string,
  options: { readonly mode?: PublicFetchMode; readonly signal?: AbortSignal } = {},
): Promise<Blob | null> {
  const mode = options.mode ?? 'direct';
  if (!isPublicRecipeUrl(raw)) return null;
  try {
    const response = await fetch(requestTarget(raw, mode), {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: options.signal ?? AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const length = Number(response.headers.get('Content-Length'));
    if (Number.isFinite(length) && length > MAX_BYTES) return null;
    const blob = await response.blob();
    return blob.size > 0 && blob.size <= MAX_BYTES ? blob : null;
  } catch {
    return null;
  }
}

export function sourceHost(raw: string): string {
  try {
    return new URL(raw.trim()).host;
  } catch {
    return raw.trim();
  }
}

export function sourceLabel(raw: string): string {
  try {
    const url = new URL(raw.trim());
    return (url.host + url.pathname).replace(/\/$/, '');
  } catch {
    return raw.trim();
  }
}
