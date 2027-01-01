import { InjectionToken } from '@angular/core';

interface Detector {
  detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]> | { rawValue: string }[];
}
export interface CameraDevice {
  deviceId: string;
  label: string;
}
export type Torch = (on: boolean) => Promise<void>;
export interface CameraOptions {
  cameraId?: string;
  fallback?: () => Promise<Detector>;
  opened?: (torch: Torch | null) => void;
}
type Camera = (
  video: HTMLVideoElement,
  receive: (code: string) => void,
  ended: () => void,
  options?: CameraOptions,
) => () => void;
type CameraList = () => Promise<CameraDevice[]>;

export const WEB_CAMERA = new InjectionToken<Camera>('WebCamera', {
  providedIn: 'root',
  factory: () => startCamera,
});

export const CAMERA_LIST = new InjectionToken<CameraList>('CameraList', {
  providedIn: 'root',
  factory: () => listCameras,
});

export async function listCameras(): Promise<CameraDevice[]> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((device) => device.kind === 'videoinput')
      .map((device, index) => {
        // Labels stay empty until the first camera access is granted.
        return { deviceId: device.deviceId, label: device.label || 'Camera ' + String(index + 1) };
      });
  } catch {
    return [];
  }
}

function torchOf(stream: MediaStream): Torch | null {
  const track = stream.getTracks().find((t) => t.kind === 'video');
  if (!track) return null;
  const capabilities: MediaTrackCapabilities & { torch?: boolean } = track.getCapabilities();
  if (!capabilities.torch) return null;
  return (on) => {
    const light: MediaTrackConstraintSet & { torch: boolean } = { torch: on };
    return track.applyConstraints({ advanced: [light] });
  };
}

export function startCamera(
  video: HTMLVideoElement,
  receive: (code: string) => void,
  ended: () => void,
  {
    cameraId = '',
    fallback = async () => (await import('./zxing-detector')).createDetector(),
    opened,
  }: CameraOptions = {},
): () => void {
  const DetectorClass = (
    window as Window & {
      BarcodeDetector?: { new (): Detector; getSupportedFormats?: () => Promise<string[]> };
    }
  ).BarcodeDetector;
  let stopped = false;
  function cancelled(): boolean {
    return stopped;
  }
  let stream: MediaStream | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function stop(): void {
    stopped = true;
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => {
      t.stop();
    });
    video.srcObject = null;
  }
  async function openStream(): Promise<MediaStream> {
    const media = navigator.mediaDevices;
    const attempts: MediaStreamConstraints[] = [
      ...(cameraId ? [{ video: { deviceId: { exact: cameraId } } }] : []),
      { video: { facingMode: { ideal: 'environment' } } },
      { video: true },
    ];
    let failure: unknown;
    for (const attempt of attempts) {
      try {
        return await media.getUserMedia({ ...attempt, audio: false });
      } catch (error) {
        failure = error;
        if (error instanceof DOMException && error.name === 'NotAllowedError') throw error;
      }
    }
    throw failure;
  }
  async function start(): Promise<void> {
    stream = await openStream();
    if (cancelled()) {
      stop();
      return;
    }
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.srcObject = stream;
    await video.play();
    opened?.(torchOf(stream));

    let detector: Detector | undefined;
    if (DetectorClass) {
      try {
        const formats = await DetectorClass.getSupportedFormats?.();
        if (
          !formats ||
          ['data_matrix', 'qr_code', 'code_128', 'ean_13', 'ean_8', 'upc_a'].every((f) =>
            formats.includes(f),
          )
        )
          detector = new DetectorClass();
      } catch {
        // A browser may expose the API without a working detection service.
      }
    }
    let native = Boolean(detector);
    let reader = detector ?? (await fallback());
    let held = '';
    async function detect(): Promise<void> {
      if (cancelled()) return;
      let results;
      try {
        results = await reader.detect(video);
      } catch (error) {
        if (cancelled()) return;
        if (!native) throw error;
        native = false;
        reader = await fallback();
        if (cancelled()) return;
        results = await reader.detect(video);
      }
      const [first] = results;
      if (cancelled()) return;
      const value = first?.rawValue ?? '';
      if (value && value !== held) receive(value);
      held = value;
      if (!cancelled())
        timer = setTimeout(() => {
          void detect().catch(fail);
        }, 150);
    }
    await detect();
  }
  function fail(): void {
    if (!cancelled()) {
      stop();
      ended();
    }
  }
  void start().catch(fail);
  return stop;
}
