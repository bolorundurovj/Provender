import { it, expect } from 'vitest';
import * as v from 'valibot';
import { testClient } from '../support/testenv';
import { picturePath, uploadPicture } from '../../src/app/api/grocy/pictures';

it('uploads a uniquely named product picture and removes the test file', async () => {
  const client = testClient();
  const filename = crypto.randomUUID() + '.png';
  const result = await client.request(
    uploadPicture({
      filename,
      mime: 'image/png',
      base64:
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+sLacAAAAASUVORK5CYII=',
    }),
  );
  if (!result.ok) throw new Error('Picture upload failed: ' + result.error.kind);
  const removed = await client.request({
    method: 'DELETE',
    path: picturePath(filename),
    service: 'grocy',
    schema: v.null(),
  });
  expect(removed.ok).toBe(true);
});
