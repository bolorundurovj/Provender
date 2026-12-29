import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ProductPictures } from '../../core/products/product-pictures';
import { ProductPictureComponent } from './product-picture.component';

it('loads the saved Grocy image, clears the previous product and handles missing pictures', async () => {
  const base64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+sLacAAAAASUVORK5CYII=';
  const request = vi
    .fn()
    .mockResolvedValueOnce('data:image/png;base64,' + base64)
    .mockResolvedValueOnce(null);
  TestBed.configureTestingModule({
    providers: [{ provide: ProductPictures, useValue: { load: request } }],
  });
  const fixture = TestBed.createComponent(ProductPictureComponent);
  const root = fixture.nativeElement as HTMLElement;
  fixture.componentRef.setInput('filename', 'cookies.png');
  await fixture.whenStable();
  expect(request).toHaveBeenCalledWith('cookies.png', 'product');
  expect(root.classList.contains('cover')).toBe(false);
  expect(root.querySelector('img')?.src).toBe('data:image/png;base64,' + base64);
  fixture.componentRef.setInput('filename', 'missing.png');
  await fixture.whenStable();
  expect(root.querySelector('img')).toBeNull();
  fixture.componentRef.setInput('filename', null);
  await fixture.whenStable();
  expect(request).toHaveBeenCalledTimes(2);
  request.mockResolvedValueOnce('data:image/png;base64,' + base64);
  fixture.componentRef.setInput('kind', 'recipe');
  fixture.componentRef.setInput('filename', 'soup.png');
  await fixture.whenStable();
  expect(request).toHaveBeenLastCalledWith('soup.png', 'recipe');
  expect(root.classList.contains('cover')).toBe(true);
});
