import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { PREFERENCE_STORE } from '../storage/preference-store';
import { IS_NATIVE_PLATFORM } from '../platform';
import { APP_VERSION } from './app-version';
import {
  compareVersions,
  defaultUpdateFetcher,
  normalizeVersion,
  releaseNotes,
  UpdateService,
  UPDATE_FETCHER,
  type UpdateFetcher,
} from './app-updates';

function setup(native: boolean, fetcher: UpdateFetcher, prefs = new Map<string, string>()) {
  TestBed.configureTestingModule({
    providers: [
      { provide: IS_NATIVE_PLATFORM, useValue: native },
      { provide: APP_VERSION, useValue: Promise.resolve('1.0.0') },
      { provide: UPDATE_FETCHER, useValue: fetcher },
      {
        provide: PREFERENCE_STORE,
        useValue: {
          get: (key: string) => prefs.get(key) ?? null,
          set: (key: string, value: string) => prefs.set(key, value),
          remove: (key: string) => prefs.delete(key),
        },
      },
    ],
  });
  return { service: TestBed.inject(UpdateService), prefs };
}

function webSetup(deployed: string | null, release: unknown = null, prefs?: Map<string, string>) {
  const deployedVersion = vi.fn<() => Promise<string | null>>().mockResolvedValue(deployed);
  const releases = vi
    .fn<(includePrerelease: boolean) => Promise<readonly unknown[]>>()
    .mockResolvedValue([]);
  const releaseByTag = vi.fn<(tag: string) => Promise<unknown>>().mockResolvedValue(release);
  const result = setup(false, { deployedVersion, releases, releaseByTag }, prefs);
  return { ...result, deployedVersion, releases, releaseByTag };
}

const webRelease = {
  tag_name: 'v1.1.0',
  body: "## What's Changed\n- First **feature**\n- Second `thing` ([link](https://example.test))\n",
  prerelease: false,
  html_url: 'https://github.test/releases/v1.1.0',
  assets: [],
};

const androidRelease = {
  tag_name: 'v1.1.0',
  body: '- Faster scanning',
  prerelease: false,
  html_url: 'https://github.test/releases/v1.1.0',
  assets: [
    {
      name: 'Provender-1.1.0.apk',
      browser_download_url: 'https://github.test/Provender-1.1.0.apk',
      size: 18_400_000,
    },
  ],
};

describe('UpdateService', () => {
  it('orders stable and prerelease versions and normalizes tags', () => {
    expect(normalizeVersion('v1.2.3')).toBe('1.2.3');
    expect(normalizeVersion('1.2')).toBeNull();
    expect(normalizeVersion(42)).toBeNull();
    expect(compareVersions('1.1.0', '1.0.0')).toBeGreaterThan(0);
    expect(compareVersions('1.1.0-beta.2', '1.1.0-beta.1')).toBeGreaterThan(0);
    expect(compareVersions('1.1.0', '1.1.0-rc.9')).toBeGreaterThan(0);
    expect(compareVersions('bad', '1.0.0')).toBeNull();
  });

  it('turns release body bullets and plain lines into plain notes', () => {
    expect(
      releaseNotes("## What's Changed\n- First **feature**\n- See [notes](https://example.test)\n"),
    ).toEqual(['First feature', 'See notes']);
    expect(releaseNotes('Just a plain release note\nhttps://example.test/compare')).toEqual([
      'Just a plain release note',
    ]);
    expect(releaseNotes(42)).toEqual([]);
  });

  it('detects the deployed web version and its release notes', async () => {
    const { service, releaseByTag } = webSetup('1.1.0', webRelease);
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    await service.checkNow();
    expect(service.available()?.version).toBe('1.1.0');
    expect(service.available()?.notes).toEqual(['First feature', 'Second thing (link)']);
    expect(service.primaryLabel()).toBe('Reload to update');
    expect(service.statusText()).toBe('Version 1.1.0 is available');
    expect(service.notesFooter()).toContain('deployed on the server');
    expect(releaseByTag).toHaveBeenCalledWith('v1.1.0');
  });

  it('reports up to date and checks manually from the primary action', async () => {
    const { service, deployedVersion } = webSetup('1.0.0');
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    await service.checkNow();
    expect(service.available()).toBeNull();
    expect(service.statusText()).toContain('Up to date');
    expect(service.primaryLabel()).toBe('Check for updates');
    service.primaryAction();
    await vi.waitFor(() => {
      expect(deployedVersion).toHaveBeenCalledTimes(2);
    });
  });

  it('keeps its state when a check fails and handles a missing deployed version', async () => {
    const failing = webSetup(null);
    await vi.waitFor(() => {
      expect(failing.service.current()).toBe('1.0.0');
    });
    await failing.service.checkNow();
    expect(failing.service.latest()).toBeNull();
    expect(failing.service.checking()).toBe(false);
    TestBed.resetTestingModule();

    const deployedVersion = vi
      .fn<() => Promise<string | null>>()
      .mockRejectedValue(new Error('offline'));
    const releases = vi
      .fn<(includePrerelease: boolean) => Promise<readonly unknown[]>>()
      .mockResolvedValue([]);
    const releaseByTag = vi.fn<(tag: string) => Promise<unknown>>().mockResolvedValue(null);
    const failingService = setup(false, { deployedVersion, releases, releaseByTag }).service;
    await vi.waitFor(() => {
      expect(failingService.current()).toBe('1.0.0');
    });
    await failingService.checkNow();
    expect(failingService.latest()).toBeNull();
    expect(failingService.checking()).toBe(false);
  });

  it('opens the signed APK asset on Android and can dismiss the banner', async () => {
    const deployedVersion = vi.fn<() => Promise<string | null>>().mockResolvedValue(null);
    const releases = vi
      .fn<(includePrerelease: boolean) => Promise<readonly unknown[]>>()
      .mockResolvedValue([androidRelease]);
    const releaseByTag = vi.fn<(tag: string) => Promise<unknown>>().mockResolvedValue(null);
    const { service, prefs } = setup(true, { deployedVersion, releases, releaseByTag });
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    await service.checkNow();
    expect(service.available()?.downloadUrl).toBe('https://github.test/Provender-1.1.0.apk');
    expect(service.available()?.size).toBe('18.4 MB');
    expect(service.primaryLabel()).toBe('Download');
    const open = vi.spyOn(window, 'open').mockReturnValue(window);
    service.openDownload();
    expect(open).toHaveBeenCalledWith(
      'https://github.test/Provender-1.1.0.apk',
      '_blank',
      'noopener,noreferrer',
    );
    open.mockRestore();
    service.dismiss();
    expect(service.showBanner()).toBe(false);
    expect(prefs.get('provender.updates.dismissed')).toBe('1.1.0');
  });

  it('falls back to the release page when the APK asset or size is missing', async () => {
    const deployedVersion = vi.fn<() => Promise<string | null>>().mockResolvedValue(null);
    const releases = vi
      .fn<(includePrerelease: boolean) => Promise<readonly unknown[]>>()
      .mockResolvedValue([
        { ...androidRelease, draft: true },
        {
          tag_name: 'v1.1.0',
          body: 'Plain release note',
          prerelease: false,
          html_url: 'https://github.test/releases/v1.1.0',
          assets: [{ name: 'notes.txt', browser_download_url: 'https://github.test/notes.txt' }],
        },
      ]);
    const releaseByTag = vi.fn<(tag: string) => Promise<unknown>>().mockResolvedValue(null);
    const { service } = setup(true, { deployedVersion, releases, releaseByTag });
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    await service.checkNow();
    expect(service.available()?.version).toBe('1.1.0');
    expect(service.available()?.downloadUrl).toBe('https://github.test/releases/v1.1.0');
    expect(service.available()?.size).toBeUndefined();
    expect(service.available()?.notes).toEqual(['Plain release note']);
    expect(service.notesFooter()).toBe('Android asks you to confirm the installation.');
  });

  it('checks prereleases only when enabled and persists the choice', async () => {
    const deployedVersion = vi.fn<() => Promise<string | null>>().mockResolvedValue(null);
    const releases = vi
      .fn<(includePrerelease: boolean) => Promise<readonly unknown[]>>()
      .mockResolvedValue([
        { ...androidRelease, tag_name: 'v1.2.0-beta.1', prerelease: true, body: '- Beta feature' },
      ]);
    const releaseByTag = vi.fn<(tag: string) => Promise<unknown>>().mockResolvedValue(null);
    const { service, prefs } = setup(true, { deployedVersion, releases, releaseByTag });
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    service.setPrereleases(true);
    await vi.waitFor(() => {
      expect(service.available()?.version).toBe('1.2.0-beta.1');
    });
    expect(releases).toHaveBeenCalledWith(true);
    expect(prefs.get('provender.updates.prerelease')).toBe('true');
  });

  it('rechecks on start when a recent check timestamp has no loaded result', async () => {
    const { service, deployedVersion } = webSetup(
      '1.1.0',
      webRelease,
      new Map([['provender.updates.lastChecked', new Date().toISOString()]]),
    );
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    service.start();
    await vi.waitFor(() => {
      expect(service.available()?.version).toBe('1.1.0');
    });
    expect(deployedVersion).toHaveBeenCalled();
  });

  it('does not auto-check when automatic checks are off', async () => {
    const { service, deployedVersion } = webSetup(
      '1.1.0',
      webRelease,
      new Map([['provender.updates.auto', 'false']]),
    );
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    service.start();
    await Promise.resolve();
    expect(deployedVersion).not.toHaveBeenCalled();
  });

  it('formats the last-checked date in the status text', async () => {
    const { service } = webSetup('1.0.0');
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    service.latest.set({ version: '1.0.0', notes: [], prerelease: false });
    service.lastChecked.set(new Date(Date.now() - 86_400_000));
    expect(service.statusText()).toContain('yesterday');
    service.lastChecked.set(new Date(2026, 0, 2, 8, 30));
    expect(service.statusText()).toContain('Jan');
  });

  it('ignores invalid and draft releases', async () => {
    const deployedVersion = vi.fn<() => Promise<string | null>>().mockResolvedValue(null);
    const releases = vi
      .fn<(includePrerelease: boolean) => Promise<readonly unknown[]>>()
      .mockResolvedValue([null, { tag_name: 'bad' }, { draft: true, tag_name: 'v9.9.9' }]);
    const releaseByTag = vi.fn<(tag: string) => Promise<unknown>>().mockResolvedValue(null);
    const { service } = setup(true, { deployedVersion, releases, releaseByTag });
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    await service.checkNow();
    expect(service.latest()).toBeNull();
    expect(service.available()).toBeNull();
  });

  it('checks immediately when automatic checks are re-enabled', async () => {
    const { service, deployedVersion } = webSetup(
      '1.1.0',
      webRelease,
      new Map([['provender.updates.auto', 'false']]),
    );
    await vi.waitFor(() => {
      expect(service.current()).toBe('1.0.0');
    });
    service.setAutomatic(true);
    await vi.waitFor(() => {
      expect(service.available()?.version).toBe('1.1.0');
    });
    expect(deployedVersion).toHaveBeenCalled();
  });

  it('does nothing on download when no update is available', () => {
    const { service } = webSetup('1.0.0');
    const open = vi.spyOn(window, 'open').mockReturnValue(window);
    service.openDownload();
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});

describe('default update fetcher', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the deployed version, wraps a single release and tolerates tag failures', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ version: 'v1.2.3' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const fetcher = defaultUpdateFetcher(window);
    await expect(fetcher.deployedVersion()).resolves.toBe('1.2.3');
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ tag_name: 'v1.2.3' }), { status: 200 }),
    );
    await expect(fetcher.releases(false)).resolves.toEqual([{ tag_name: 'v1.2.3' }]);
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([{ tag_name: 'v1.2.3' }]), { status: 200 }),
    );
    await expect(fetcher.releases(true)).resolves.toEqual([{ tag_name: 'v1.2.3' }]);
    fetchMock.mockResolvedValueOnce(new Response('[]', { status: 200 }));
    await expect(fetcher.deployedVersion()).resolves.toBeNull();
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    await expect(fetcher.releaseByTag('v1.2.3')).resolves.toBeNull();
    await expect(defaultUpdateFetcher(null).deployedVersion()).resolves.toBeNull();
  });
});
