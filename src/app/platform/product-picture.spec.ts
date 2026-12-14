import { vi } from 'vitest';
import { importPicture, readPicture } from './product-picture';

describe('Imported pictures', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('uses an isolated HTTPS request and preserves the uploaded bytes', async () => {
    const file = new Blob([new Uint8Array([255, 216, 255, 224])], { type: 'image/jpeg' });
    const request = vi
      .fn()
      .mockResolvedValue({ ok: true, headers: new Headers(), blob: () => Promise.resolve(file) });
    vi.stubGlobal('fetch', request);
    const image = await importPicture('https://images.example.org/milk.jpg');
    expect(image?.base64).toBe('/9j/4A==');
    expect(image?.filename).toMatch(/\.jpg$/);
    expect(request).toHaveBeenCalledWith(
      new URL('https://images.example.org/milk.jpg'),
      expect.objectContaining({
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      }),
    );
  });
  it('does not forward data for unsafe URLs and returns no picture on failure', async () => {
    const request = vi.fn().mockRejectedValue(new Error('unavailable'));
    vi.stubGlobal('fetch', request);
    expect(await importPicture('http://example.org/')).toBeNull();
    expect(await importPicture('data:image/png;base64,AA==')).toBeNull();
    expect(request).not.toHaveBeenCalled();
    expect(await importPicture('https://example.org/')).toBeNull();
    request.mockResolvedValue({ ok: false });
    expect(await importPicture('https://example.org/')).toBeNull();
  });
  it('resizes large uploads and retries a smaller edge until below the upload limit', async () => {
    const close = vi.fn();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 3000, height: 1500, close }),
    );
    const ctx = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    const big = new Blob([new Uint8Array(2_000_000)], { type: 'image/png' });
    const small = new Blob([new Uint8Array([255, 216, 255, 224])], { type: 'image/jpeg' });
    const encode = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementationOnce((cb) => {
        cb(big);
      })
      .mockImplementationOnce((cb) => {
        cb(small);
      });
    try {
      expect(await readPicture(big)).toMatchObject({ mime: 'image/jpeg', base64: '/9j/4A==' });
      expect(encode).toHaveBeenCalledTimes(2);
      expect(close).toHaveBeenCalledOnce();
    } finally {
      ctx.mockRestore();
      encode.mockRestore();
    }
  });
  it('rejects mismatched, unsupported, empty and oversized files', async () => {
    for (const file of [
      new Blob(['bad'], { type: 'image/png' }),
      new Blob(['<svg/>'], { type: 'image/svg+xml' }),
      new Blob([], { type: 'image/jpeg' }),
      new Blob([new Uint8Array(20971521)], { type: 'image/webp' }),
    ])
      expect(await readPicture(file)).toBeNull();
  });
});
