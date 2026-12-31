import { describe, expect, it, vi } from 'vitest';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import {
  createFetchServer,
  fetchPublic,
  isFetchServer,
  isPublicHttpUrl,
} from './recipe-fetch-service.mjs';

describe('recipe fetch service', () => {
  it('accepts public https only', () => {
    expect(isPublicHttpUrl('https://www.liveeatlearn.com/recipe/')).toBe(true);
    expect(isPublicHttpUrl('http://example.org/')).toBe(false);
    expect(isPublicHttpUrl('https://127.0.0.1/x')).toBe(false);
    expect(isPublicHttpUrl('https://192.168.0.5/x')).toBe(false);
    expect(isPublicHttpUrl('https://[fd00::1]/x')).toBe(false);
    expect(isPublicHttpUrl('https://user:pass@example.org/x')).toBe(false);
  });

  it('returns blocked before any network call', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchPublic('https://127.0.0.1/secret')).toEqual({ status: 'blocked' });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('streams html bodies within the size cap', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<html>ok</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
      ),
    );
    const result = await fetchPublic('https://example.org/recipe');
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.contentType).toBe('text/html');
      expect(result.body.toString()).toBe('<html>ok</html>');
    }
    vi.unstubAllGlobals();
  });

  it('rejects oversized responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('x', {
          status: 200,
          headers: { 'Content-Type': 'text/html', 'Content-Length': String(3 * 1024 * 1024) },
        }),
      ),
    );
    expect((await fetchPublic('https://example.org/big')).status).toBe('error');
    vi.unstubAllGlobals();
  });

  it('maps network failures to error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await fetchPublic('https://example.org/x')).toEqual({ status: 'error', code: 502 });
    vi.unstubAllGlobals();
    void Buffer.from([]);
  });

  it('recognises its own server and rejects anything else', async () => {
    const own = createFetchServer();
    await new Promise((resolve) => own.listen(0, '127.0.0.1', resolve));
    const ownPort = own.address().port;
    try {
      expect(await isFetchServer(ownPort)).toBe(true);
    } finally {
      await new Promise((resolve) => own.close(resolve));
    }

    const other = createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('hello');
    });
    await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
    const otherPort = other.address().port;
    try {
      expect(await isFetchServer(otherPort)).toBe(false);
    } finally {
      await new Promise((resolve) => other.close(resolve));
    }

    expect(await isFetchServer(0)).toBe(false);
  });
});
