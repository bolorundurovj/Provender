import { BarcodeFormat, DataMatrixWriter } from '@zxing/library';
import { decodeFrame, createDetector } from './zxing-detector';
import { vi } from 'vitest';

it('decodes an EAN-13 camera frame and ignores a blank frame', () => {
  const bars =
    '10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101';
  const frame = new Int32Array(480 * 240).fill(-1);
  expect(decodeFrame(frame, 480, 240)).toBeNull();
  for (let y = 50; y < 190; y++)
    for (let x = 0; x < 380; x++) if (bars[Math.floor(x / 4)] === '1') frame[y * 480 + 50 + x] = 0;
  expect(decodeFrame(frame, 480, 240)).toBe('4006381333931');
});
it('reads a Grocy Data Matrix label from a video frame', () => {
  const matrix = new DataMatrixWriter().encode(
    'grcy:p:3',
    BarcodeFormat.DATA_MATRIX,
    0,
    0,
    new Map(),
  );
  const pixels = new Int32Array(240 * 240).fill(-1);
  for (let y = 0; y < 140; y++)
    for (let x = 0; x < 140; x++)
      if (matrix.get(Math.floor(x / 10), Math.floor(y / 10))) pixels[(y + 50) * 240 + 50 + x] = 0;
  const mock = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({ data: pixels }),
  } as unknown as CanvasRenderingContext2D);
  try {
    const detector = createDetector();
    expect(detector.detect(document.createElement('video'))).toEqual([]);
    const video = document.createElement('video');
    Object.defineProperties(video, { videoWidth: { value: 240 }, videoHeight: { value: 240 } });
    expect(detector.detect(video)).toEqual([{ rawValue: 'grcy:p:3' }]);
  } finally {
    mock.mockRestore();
  }
});
