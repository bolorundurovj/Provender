import * as v from 'valibot';
import type { ApiRequest } from '../core/api-client';
import type { ProductPicture } from '../../platform/product-picture';

function filePath(group: string, filename: string): string {
  return (
    'files/' +
    group +
    '/' +
    encodeURIComponent(btoa(String.fromCharCode(...new TextEncoder().encode(filename))))
  );
}

export function picturePath(filename: string): string {
  return filePath('productpictures', filename);
}

export function recipePicturePath(filename: string): string {
  return filePath('recipepictures', filename);
}

function uploadTo(path: string, picture: ProductPicture): ApiRequest<null> {
  return {
    service: 'grocy',
    method: 'PUT',
    path,
    body: { type: 'file', value: picture.base64, mime: picture.mime },
    schema: v.null(),
  };
}

export function uploadPicture(picture: ProductPicture): ApiRequest<null> {
  return uploadTo(picturePath(picture.filename), picture);
}

export function uploadRecipePicture(picture: ProductPicture): ApiRequest<null> {
  return uploadTo(recipePicturePath(picture.filename), picture);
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

export function getRecipePicture(filename: string): ApiRequest<string> {
  return {
    service: 'grocy',
    method: 'GET',
    path: recipePicturePath(filename),
    binary: true,
    schema: v.string(),
  };
}
