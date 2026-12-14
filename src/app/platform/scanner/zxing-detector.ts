import {
  BinaryBitmap,
  HybridBinarizer,
  type Reader,
  MultiFormatOneDReader,
  DataMatrixReader,
  QRCodeReader,
  RGBLuminanceSource,
} from '@zxing/library';

function readers(): Reader[] {
  return [new MultiFormatOneDReader(), new DataMatrixReader(), new QRCodeReader()];
}

export function decodeFrame(
  pixels: Int32Array,
  width: number,
  height: number,
  formats = readers(),
): string | null {
  const source = new RGBLuminanceSource(pixels, width, height);

  const bitmap = new BinaryBitmap(new HybridBinarizer(source));
  for (const reader of formats) {
    try {
      return reader.decode(bitmap).getText();
    } catch {
      // A frame may have no code or use a different format.
      continue;
    } finally {
      reader.reset();
    }
  }
  return null;
}

export function createDetector(): { detect(video: HTMLVideoElement): { rawValue: string }[] } {
  const formats = readers();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Camera canvas unavailable');
  return {
    detect(video: HTMLVideoElement) {
      if (!video.videoWidth || !video.videoHeight) return [];
      const width = Math.min(1280, video.videoWidth);
      const height = Math.round((video.videoHeight * width) / video.videoWidth);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.drawImage(video, 0, 0, width, height);
      const frame = context.getImageData(0, 0, width, height);
      const rawValue = decodeFrame(new Int32Array(frame.data.buffer), width, height, formats);
      return rawValue ? [{ rawValue }] : [];
    },
  };
}
