import { createServer } from 'node:http';
import { Buffer } from 'node:buffer';

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8000;

export function isPublicHttpUrl(raw) {
  try {
    const url = new URL(String(raw).trim());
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

export async function fetchPublic(raw) {
  if (!isPublicHttpUrl(raw)) {
    return { status: 'blocked' };
  }
  try {
    const response = await fetch(new URL(String(raw).trim()), {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return { status: 'error', code: response.status };
    const type = response.headers.get('Content-Type') ?? 'application/octet-stream';
    const length = Number(response.headers.get('Content-Length'));
    if (Number.isFinite(length) && length > MAX_BYTES) return { status: 'error', code: 413 };
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > MAX_BYTES) return { status: 'error', code: 413 };
    return {
      status: 'ok',
      contentType: type.split(';')[0].trim(),
      body: bytes,
      finalUrl: response.url || String(raw).trim(),
    };
  } catch {
    return { status: 'error', code: 502 };
  }
}

function readUrl(request) {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  return url.searchParams.get('u') ?? url.searchParams.get('url') ?? '';
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

// A bare GET answers 400 {"error":"blocked"} only from our own service.
export async function isFetchServer(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${String(port)}/recipe-fetch`, {
      signal: AbortSignal.timeout(1500),
    });
    return (await response.json())?.error === 'blocked';
  } catch {
    return false;
  }
}

export function createFetchServer() {
  return createServer(async (req, res) => {
    if (req.method !== 'GET' || !req.url || !req.url.startsWith('/recipe-fetch')) {
      sendJson(res, 404, { error: 'not-found' });
      return;
    }
    const result = await fetchPublic(readUrl(req));
    if (result.status === 'blocked') {
      sendJson(res, 400, { error: 'blocked' });
      return;
    }
    if (result.status === 'error') {
      sendJson(res, 502, { error: 'fetch-failed' });
      return;
    }
    res.writeHead(200, {
      'Content-Type': result.contentType,
      'X-Recipe-Fetch-Url': result.finalUrl,
      'Cache-Control': 'no-store',
    });
    res.end(result.body);
  });
}

const invoked = process.argv[1] ? process.argv[1].replace(/\\/g, '/') : '';
if (import.meta.url.endsWith(invoked.slice(invoked.lastIndexOf('/')))) {
  const port = Number(process.env.RECIPE_FETCH_PORT || 9286);
  createFetchServer().listen(port, '127.0.0.1', () => {
    console.log(`recipe-fetch listening on http://127.0.0.1:${port}/recipe-fetch?u=...`);
  });
}
