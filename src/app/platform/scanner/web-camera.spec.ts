import { vi } from 'vitest';
import { listCameras, startCamera, type Torch } from './web-camera';

describe('Web camera', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('keeps a held barcode from generating duplicate scans and stops capture on exit', async () => {
    vi.useFakeTimers();
    const detect = vi.fn().mockResolvedValue([{ rawValue: '4008452011004' }]);
    const stop = vi.fn(),
      receive = vi.fn(),
      ended = vi.fn();
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = detect;
      },
    );
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) },
    });
    const video = document.createElement('video');
    video.play = vi.fn().mockResolvedValue(undefined);
    const close = startCamera(video, receive, ended);
    await vi.advanceTimersByTimeAsync(350);
    expect(receive).toHaveBeenCalledTimes(1);
    detect.mockResolvedValueOnce([]);
    await vi.advanceTimersByTimeAsync(350);
    expect(receive).toHaveBeenCalledTimes(2);
    close();
    expect(stop).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
    expect(ended).not.toHaveBeenCalled();
  });
  it('keeps a granted stream open if the native detector fails on its first frame', async () => {
    const stop = vi.fn(),
      ended = vi.fn(),
      receive = vi.fn();
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = vi.fn().mockRejectedValue(new Error('Detection unavailable'));
      },
    );
    const stream = { getTracks: () => [{ stop }] };
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const video = document.createElement('video');
    video.play = vi.fn().mockResolvedValue(undefined);
    const fallback = vi.fn().mockResolvedValue({ detect: () => [{ rawValue: 'grcy:p:3' }] });
    const close = startCamera(video, receive, ended, { fallback });
    try {
      await vi.waitFor(() => {
        expect(receive).toHaveBeenCalledWith('grcy:p:3');
      });
      expect(video.srcObject).toBe(stream);
      expect(getUserMedia).toHaveBeenCalledOnce();
      expect(stop).not.toHaveBeenCalled();
      expect(ended).not.toHaveBeenCalled();
    } finally {
      close();
    }
    expect(stop).toHaveBeenCalledOnce();
  });
  it('releases a camera that became available after the page closed', async () => {
    const stop = vi.fn();
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = vi.fn();
      },
    );
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) },
    });
    startCamera(document.createElement('video'), vi.fn(), vi.fn())();
    await vi.waitFor(() => {
      expect(stop).toHaveBeenCalledOnce();
    });
  });
  it.each([true, false])(
    'falls back on denied or unavailable camera access (detector %s)',
    async (available) => {
      const ended = vi.fn();
      vi.stubGlobal(
        'BarcodeDetector',
        available
          ? class {
              detect = vi.fn();
            }
          : undefined,
      );
      vi.stubGlobal('navigator', {
        mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new Error('denied')) },
      });
      startCamera(document.createElement('video'), vi.fn(), ended);
      await vi.waitFor(() => {
        expect(ended).toHaveBeenCalledOnce();
      });
    },
  );
  it('retries with generic video constraints when environment facingMode is rejected', async () => {
    const stop = vi.fn(),
      ended = vi.fn();
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new Error('OverconstrainedError'))
      .mockResolvedValueOnce({ getTracks: () => [{ stop }] });
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = vi.fn().mockResolvedValue([]);
      },
    );
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const video = document.createElement('video');
    video.play = vi.fn().mockResolvedValue(undefined);
    const close = startCamera(video, vi.fn(), ended);
    await vi.waitFor(() => {
      expect(getUserMedia).toHaveBeenCalledTimes(2);
    });
    expect(getUserMedia).toHaveBeenNthCalledWith(2, { video: true, audio: false });
    expect(ended).not.toHaveBeenCalled();
    close();
  });
  it('does not retry when camera permission is explicitly denied', async () => {
    const ended = vi.fn();
    const getUserMedia = vi
      .fn()
      .mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    startCamera(document.createElement('video'), vi.fn(), ended);
    await vi.waitFor(() => {
      expect(ended).toHaveBeenCalledOnce();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
  it('opens the chosen camera, reports the preview and falls back when it is gone', async () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }] };
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Unplugged', 'OverconstrainedError'))
      .mockResolvedValueOnce(stream);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = vi.fn().mockResolvedValue([]);
      },
    );
    const video = document.createElement('video');
    video.play = vi.fn().mockResolvedValue(undefined);
    const opened = vi.fn();
    const close = startCamera(video, vi.fn(), vi.fn(), { cameraId: 'camera-2', opened });
    try {
      await vi.waitFor(() => {
        expect(opened).toHaveBeenCalledOnce();
      });
      expect(opened).toHaveBeenCalledWith(null);
      expect(getUserMedia.mock.calls).toEqual([
        [{ video: { deviceId: { exact: 'camera-2' } }, audio: false }],
        [{ video: { facingMode: { ideal: 'environment' } }, audio: false }],
      ]);
      expect(video.srcObject).toBe(stream);
    } finally {
      close();
    }
  });
  it('hands over a torch switch when the camera has a light', async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const track = {
      kind: 'video',
      stop: vi.fn(),
      applyConstraints,
      getCapabilities: () => ({ torch: true }),
    };
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }) },
    });
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect = vi.fn().mockResolvedValue([]);
      },
    );
    const video = document.createElement('video');
    video.play = vi.fn().mockResolvedValue(undefined);
    const torches: (Torch | null)[] = [];
    const close = startCamera(video, vi.fn(), vi.fn(), { opened: (t) => torches.push(t) });
    try {
      await vi.waitFor(() => {
        expect(torches).toHaveLength(1);
      });
      await torches[0]?.(true);
      expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
    } finally {
      close();
    }
  });
  it('lists video inputs and numbers the ones the browser has not labelled', async () => {
    vi.stubGlobal('navigator', {
      mediaDevices: {
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: 'audioinput', deviceId: 'mic', label: 'Microphone' },
          { kind: 'videoinput', deviceId: 'front', label: '' },
          { kind: 'videoinput', deviceId: 'back', label: 'camera2 0, facing back' },
        ]),
      },
    });
    await expect(listCameras()).resolves.toEqual([
      { deviceId: 'front', label: 'Camera 1' },
      { deviceId: 'back', label: 'camera2 0, facing back' },
    ]);
  });
  it.each(['unavailable', 'missing', 'rejected'] as const)(
    'lists no cameras when enumeration is %s',
    async (mode) => {
      const mediaDevices =
        mode === 'unavailable'
          ? undefined
          : mode === 'missing'
            ? {}
            : { enumerateDevices: vi.fn().mockRejectedValue(new Error('denied')) };
      vi.stubGlobal('navigator', { mediaDevices });
      await expect(listCameras()).resolves.toEqual([]);
    },
  );
});
