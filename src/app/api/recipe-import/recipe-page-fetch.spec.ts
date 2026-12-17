import { describe, expect, it, vi } from 'vitest';
import { fetchRecipePage, isPublicRecipeUrl, sourceLabel } from './recipe-page-fetch';

describe('isPublicRecipeUrl', () => {
  it('accepts public https urls', () => {
    expect(isPublicRecipeUrl('https://saltandstock.blog/recipes/eggs')).toBe(true);
  });

  it('rejects credentials, loopback, LAN and metadata hosts', () => {
    expect(isPublicRecipeUrl('https://user:pass@example.org/r')).toBe(false);
    expect(isPublicRecipeUrl('https://localhost/r')).toBe(false);
    expect(isPublicRecipeUrl('https://127.0.0.1/r')).toBe(false);
    expect(isPublicRecipeUrl('https://192.168.0.204/r')).toBe(false);
    expect(isPublicRecipeUrl('https://10.0.0.5/r')).toBe(false);
    expect(isPublicRecipeUrl('https://169.254.169.254/r')).toBe(false);
    expect(isPublicRecipeUrl('https://[::1]/r')).toBe(false);
    expect(isPublicRecipeUrl('https://[fd00::1]/r')).toBe(false);
    expect(isPublicRecipeUrl('https://172.16.0.1/r')).toBe(false);
  });

  it('rejects non-https and intranet names', () => {
    expect(isPublicRecipeUrl('http://example.org/r')).toBe(false);
    expect(isPublicRecipeUrl('https://nas.local/r')).toBe(false);
    expect(isPublicRecipeUrl('not a url')).toBe(false);
  });
});

describe('fetchRecipePage', () => {
  it('fetches html without credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<html>ok</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchRecipePage('https://saltandstock.blog/recipes/eggs');
    expect(result).toMatchObject({ status: 'ok', html: '<html>ok</html>' });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
    );
    vi.unstubAllGlobals();
  });

  it('uses the same-origin proxy in proxy mode', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('<html>ok</html>', {
        status: 200,
        headers: {
          'Content-Type': 'text/html',
          'X-Recipe-Fetch-Url': 'https://saltandstock.blog/recipes/eggs',
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchRecipePage('https://saltandstock.blog/recipes/eggs', {
      mode: 'proxy',
    });
    expect(result).toMatchObject({
      status: 'ok',
      finalUrl: 'https://saltandstock.blog/recipes/eggs',
    });
    const target = fetchMock.mock.calls[0]?.[0] as string;
    expect(target).toContain('/recipe-fetch?u=');
    vi.unstubAllGlobals();
  });

  it('blocks unsafe urls before fetching', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await fetchRecipePage('https://127.0.0.1/secret')).toEqual({ status: 'blocked' });
    expect(await fetchRecipePage('https://127.0.0.1/secret', { mode: 'proxy' })).toEqual({
      status: 'blocked',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('returns error on oversized or non-html responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('MZ', {
          status: 200,
          headers: { 'Content-Type': 'application/octet-stream' },
        }),
      ),
    );
    expect(await fetchRecipePage('https://example.org/file')).toEqual({ status: 'error' });
    vi.unstubAllGlobals();
  });
});

describe('sourceLabel', () => {
  it('drops the trailing slash', () => {
    expect(sourceLabel('https://saltandstock.blog/recipes/eggs/')).toBe(
      'saltandstock.blog/recipes/eggs',
    );
  });
});
