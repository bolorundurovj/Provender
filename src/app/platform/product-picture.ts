import { InjectionToken } from '@angular/core';

export interface ProductPicture {
  readonly filename: string;
  readonly mime: string;
  readonly base64: string;
}
const MAX_SIZE = 20 * 1024 * 1024;
const UPLOAD_LIMIT = 192 * 1024;

async function shrink(file: Blob): Promise<Blob | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return null;
    for (const edge of [1024, 768, 512, 320]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', 0.82);
      });
      if (blob?.size && blob.size <= UPLOAD_LIMIT) return blob;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
const extensions = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

export async function readPicture(file: Blob): Promise<ProductPicture | null> {
  const extension = extensions.get(file.type);
  if (!extension || file.size > MAX_SIZE || !file.size) return null;
  if (file.size > UPLOAD_LIMIT) {
    const smaller = await shrink(file).catch(() => null);
    return smaller ? readPicture(smaller) : null;
  }
  const base64 = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve((typeof reader.result === 'string' ? reader.result : '').split(',')[1] ?? '');
    };
    reader.onerror = () => {
      resolve('');
    };
    reader.readAsDataURL(file);
  });
  const header = atob(base64.slice(0, 16));
  const valid =
    file.type === 'image/jpeg'
      ? header.startsWith('\xff\xd8\xff')
      : file.type === 'image/png'
        ? header.startsWith('\x89PNG\r\n\x1a\n')
        : header.startsWith('RIFF') && header.slice(8) === 'WEBP';
  return valid
    ? { filename: crypto.randomUUID() + '.' + extension, mime: file.type, base64 }
    : null;
}

// A lookup URL is external. Never send Grocy headers, cookies or the app URL.
export async function importPicture(address: string): Promise<ProductPicture | null> {
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const response = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok || Number(response.headers.get('Content-Length')) > MAX_SIZE) return null;
    return await readPicture(await response.blob());
  } catch {
    return null;
  }
}
export const IMPORT_PICTURE = new InjectionToken<typeof importPicture>('ImportPicture', {
  providedIn: 'root',
  factory: () => importPicture,
});
