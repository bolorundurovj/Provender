import { vi } from 'vitest';
import { startCamera } from './web-camera';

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
    const close = startCamera(video, receive, ended, fallback);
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
});
