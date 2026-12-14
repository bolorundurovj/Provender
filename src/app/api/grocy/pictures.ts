import * as v from 'valibot';
import type { ApiRequest } from '../core/api-client';
import type { ProductPicture } from '../../platform/product-picture';

export function picturePath(filename: string): string {
  return (
    'files/productpictures/' +
    encodeURIComponent(btoa(String.fromCharCode(...new TextEncoder().encode(filename))))
  );
}
export function uploadPicture(picture: ProductPicture): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'PUT',
    path: picturePath(picture.filename),
    body: { type: 'file', value: picture.base64, mime: picture.mime },
    schema: v.null(),
  };
}

export function getPicture(filename: string): ApiRequest<string> {
  return {
    service: 'grocy',
    method: 'GET',
    path: picturePath(filename),
    binary: true,
    schema: v.string(),
  };
}
