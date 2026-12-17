import { describe, expect, it, vi } from 'vitest';
import { fetchRecipePage, isPublicRecipeUrl, sourceHost, sourceLabel } from './recipe-page-fetch';

describe('recipe page fetch edge cases', () => {
  it('reports the host and label', () => {
    expect(sourceHost('https://blog.example/recipes/eggs')).toBe('blog.example');
    expect(sourceHost('not a url')).toBe('not a url');
    expect(sourceLabel('not a url')).toBe('not a url');
    expect(sourceLabel('https://blog.example/recipes/eggs')).toBe('blog.example/recipes/eggs');
  });

  it('rejects more intranet forms', () => {
    expect(isPublicRecipeUrl('https://172.31.255.255/x')).toBe(false);
    expect(isPublicRecipeUrl('https://172.32.0.1/x')).toBe(true);
    expect(isPublicRecipeUrl('https://169.254.1.1/x')).toBe(false);
    expect(isPublicRecipeUrl('https://[fe80::1]/x')).toBe(false);
    expect(isPublicRecipeUrl('https://printer.lan/x')).toBe(false);
    expect(isPublicRecipeUrl('https://intranet/x')).toBe(false);
    expect(isPublicRecipeUrl('https://user@example.org/x')).toBe(false);
    expect(isPublicRecipeUrl('ftp://example.org/x')).toBe(false);
    expect(isPublicRecipeUrl('')).toBe(false);
  });

  it('rejects oversized html by content-length and body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('x', {
          status: 200,
          headers: { 'Content-Type': 'text/html', 'Content-Length': String(3 * 1024 * 1024) },
        }),
      ),
    );
    expect(await fetchRecipePage('https://example.org/big')).toEqual({ status: 'error' });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('x'.repeat(3 * 1024 * 1024), {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );
    expect(await fetchRecipePage('https://example.org/big2')).toEqual({ status: 'error' });
    vi.unstubAllGlobals();
  });

  it('treats thrown fetch errors as failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await fetchRecipePage('https://example.org/x')).toEqual({ status: 'error' });
    vi.unstubAllGlobals();
  });
});
