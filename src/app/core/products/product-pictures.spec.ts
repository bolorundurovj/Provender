import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Api } from '../../api/core/api.service';
import { ProductPictures } from './product-pictures';

it('loads only recognized images through the authenticated Grocy file endpoint', async () => {
  const request = vi.fn();
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { request } }] });
  const pictures = TestBed.inject(ProductPictures);
  for (const [mime, value] of [
    ['jpeg', '/9j/4A=='],
    ['png', 'iVBORw0KGgo='],
    ['gif', 'R0lGODlh'],
    ['webp', 'UklGRg=='],
  ] as const) {
    request.mockResolvedValueOnce({ ok: true, value });
    expect(await pictures.load('cookies.png')).toBe('data:image/' + mime + ';base64,' + value);
  }
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      method: 'GET',
      path: 'files/productpictures/' + encodeURIComponent(btoa('cookies.png')),
      binary: true,
    }),
  );
  request
    .mockResolvedValueOnce({ ok: true, value: 'unexpected' })
    .mockResolvedValueOnce({ ok: false });
  expect(await pictures.load('bad.png')).toBeNull();
  expect(await pictures.load('missing.jpg')).toBeNull();
  request.mockResolvedValueOnce({ ok: true, value: '/9j/4A==' });
  expect(await pictures.load('soup.jpg', 'recipe')).toBe('data:image/jpeg;base64,/9j/4A==');
  expect(request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      method: 'GET',
      path: 'files/recipepictures/' + encodeURIComponent(btoa('soup.jpg')),
      binary: true,
    }),
  );
});
