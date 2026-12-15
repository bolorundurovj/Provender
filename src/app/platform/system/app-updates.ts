import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { PREFERENCE_STORE } from '../storage/preference-store';
import { IS_NATIVE_PLATFORM } from '../platform';
import { APP_VERSION } from './app-version';

const GITHUB_REPOSITORY = 'bolorundurovj/Provender';
const WEB_CHECK_MS = 4 * 60 * 60 * 1000;
const ANDROID_CHECK_MS = 24 * 60 * 60 * 1000;
const POLL_MS = 60_000;
const VERSION = /^(0|[1-9]\d?)\.(0|[1-9]\d?)\.(0|[1-9]\d?)(?:-(alpha|beta|rc)\.(0|[1-9]\d?))?$/;

export interface AvailableUpdate {
  version: string;
  notes: readonly string[];
  prerelease: boolean;
  downloadUrl?: string | undefined;
  size?: string | undefined;
  url?: string | undefined;
}

export interface UpdateFetcher {
  deployedVersion(): Promise<string | null>;
  releases(includePrerelease: boolean): Promise<readonly unknown[]>;
  releaseByTag(tag: string): Promise<unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

export function normalizeVersion(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/^v/, '');
  return VERSION.test(trimmed) ? trimmed : null;
}

function parseVersion(value: string): { parts: number[]; rank: number; sequence: number } | null {
  const match = VERSION.exec(value);
  if (!match) return null;
  const rank = match[4] ? ['alpha', 'beta', 'rc'].indexOf(match[4]) : 3;
  return {
    parts: [Number(match[1]), Number(match[2]), Number(match[3])],
    rank,
    sequence: match[5] ? Number(match[5]) : 0,
  };
}

export function compareVersions(first: string, second: string): number | null {
  const a = parseVersion(first);
  const b = parseVersion(second);
  if (!a || !b) return null;
  for (let i = 0; i < 3; i += 1) {
    const diff = (a.parts[i] ?? 0) - (b.parts[i] ?? 0);
    if (diff !== 0) return diff;
  }
  if (a.rank !== b.rank) return a.rank - b.rank;
  return a.sequence - b.sequence;
}

function cleanNote(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

export function releaseNotes(body: unknown): string[] {
  if (typeof body !== 'string') return [];
  const bullets: string[] = [];
  const fallback: string[] = [];
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    const bullet = /^[-*]\s+(.+)$/.exec(line)?.[1];
    if (bullet) {
      const note = cleanNote(bullet);
      if (note && !/^https?:\/\//.test(note)) bullets.push(note);
      continue;
    }
    if (
      line &&
      !line.startsWith('#') &&
      !line.startsWith('|') &&
      !line.includes('compare/') &&
      !/^https?:\/\//.test(line)
    ) {
      const note = cleanNote(line);
      if (note.length > 3) fallback.push(note);
    }
  }
  return (bullets.length ? bullets : fallback).slice(0, 6);
}

function parseRelease(raw: unknown): AvailableUpdate | null {
  if (!isRecord(raw) || raw['draft'] === true) return null;
  const version = normalizeVersion(raw['tag_name']) ?? normalizeVersion(raw['name']);
  if (!version) return null;
  const assets = Array.isArray(raw['assets']) ? raw['assets'].filter(isRecord) : [];
  const asset =
    assets.find((item) => asString(item['name']) === `Provender-${version}.apk`) ??
    assets.find((item) => asString(item['name'])?.endsWith('.apk'));
  const sizeBytes = typeof asset?.['size'] === 'number' ? asset['size'] : null;
  const downloadUrl = asString(asset?.['browser_download_url']) ?? asString(raw['html_url']);
  const url = asString(raw['html_url']);
  return {
    version,
    notes: releaseNotes(raw['body']),
    prerelease: raw['prerelease'] === true,
    ...(downloadUrl ? { downloadUrl } : {}),
    ...(sizeBytes !== null ? { size: `${(sizeBytes / 1_000_000).toFixed(1)} MB` } : {}),
    ...(url ? { url } : {}),
  };
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Update check failed with ${String(response.status)}`);
  return (await response.json()) as unknown;
}

export function defaultUpdateFetcher(view: Window | null): UpdateFetcher {
  return {
    async deployedVersion(): Promise<string | null> {
      if (!view) return null;
      const data = await fetchJson(new URL('version.json', view.document.baseURI).toString());
      return isRecord(data) ? normalizeVersion(data['version']) : null;
    },
    async releases(includePrerelease: boolean): Promise<readonly unknown[]> {
      const url = includePrerelease
        ? `https://api.github.com/repos/${GITHUB_REPOSITORY}/releases?per_page=20`
        : `https://api.github.com/repos/${GITHUB_REPOSITORY}/releases/latest`;
      const data = await fetchJson(url);
      return isUnknownArray(data) ? data : [data];
    },
    async releaseByTag(tag: string): Promise<unknown> {
      try {
        return await fetchJson(
          `https://api.github.com/repos/${GITHUB_REPOSITORY}/releases/tags/${encodeURIComponent(tag)}`,
        );
      } catch {
        return null;
      }
    },
  };
}

export const UPDATE_FETCHER = new InjectionToken<UpdateFetcher>('UpdateFetcher', {
  providedIn: 'root',
  factory: () => defaultUpdateFetcher(inject(DOCUMENT).defaultView),
});

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatChecked(date: Date | null, now = new Date()): string {
  if (!date) return 'not checked yet';
  const startOfDay = (d: Date): number =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  if (days === 0) return `today, ${time}`;
  if (days === 1) return `yesterday, ${time}`;
  return `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly storage = inject(PREFERENCE_STORE);
  private readonly fetcher = inject(UPDATE_FETCHER);
  private readonly native = inject(IS_NATIVE_PLATFORM);
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly ready: Promise<string>;
  private started = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  readonly current = signal('');
  readonly latest = signal<AvailableUpdate | null>(null);
  readonly checking = signal(false);
  readonly automatic = signal(this.storage.get('provender.updates.auto') !== 'false');
  readonly prereleases = signal(this.storage.get('provender.updates.prerelease') === 'true');
  readonly dismissed = signal(this.storage.get('provender.updates.dismissed') ?? '');
  readonly lastChecked = signal<Date | null>(
    parseDate(this.storage.get('provender.updates.lastChecked')),
  );
  readonly available = computed<AvailableUpdate | null>(() => {
    const update = this.latest();
    const current = this.current();
    if (!update || !current) return null;
    const compared = compareVersions(update.version, current);
    return compared !== null && compared > 0 ? update : null;
  });
  readonly showBanner = computed(() => {
    const update = this.available();
    return update !== null && this.dismissed() !== update.version;
  });
  readonly statusText = computed(() => {
    if (this.checking()) return 'Checking for updates…';
    const update = this.available();
    if (update) return `Version ${update.version} is available`;
    if (this.latest()) return `Up to date · checked ${formatChecked(this.lastChecked())}`;
    return 'Not checked yet';
  });
  readonly primaryLabel = computed<string | null>(() => {
    if (this.checking()) return null;
    if (this.available()) return this.native ? 'Download' : 'Reload to update';
    return 'Check for updates';
  });
  readonly notesFooter = computed(() => {
    const update = this.available();
    if (!update) return '';
    if (this.native) {
      return update.size
        ? `Download size ${update.size}. Android asks you to confirm the installation.`
        : 'Android asks you to confirm the installation.';
    }
    return `Version ${update.version} is deployed on the server; this tab still runs ${this.current()}. Reloading keeps unsaved drafts.`;
  });

  constructor() {
    this.ready = inject(APP_VERSION)
      .then((version) => {
        this.current.set(version);
        return version;
      })
      .catch(() => {
        this.current.set('');
        return '';
      });
    inject(DestroyRef).onDestroy(() => {
      if (this.timer) clearInterval(this.timer);
    });
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    void this.maybeAutoCheck();
    this.timer = setInterval(() => void this.maybeAutoCheck(), POLL_MS);
  }

  setAutomatic(value: boolean): void {
    this.automatic.set(value);
    this.storage.set('provender.updates.auto', String(value));
    if (value) void this.maybeAutoCheck(true);
  }

  setPrereleases(value: boolean): void {
    this.prereleases.set(value);
    this.storage.set('provender.updates.prerelease', String(value));
    void this.checkNow();
  }

  dismiss(): void {
    const update = this.available();
    if (!update) return;
    this.dismissed.set(update.version);
    this.storage.set('provender.updates.dismissed', update.version);
  }

  primaryAction(): void {
    if (this.checking()) return;
    if (this.available()) {
      if (this.native) this.openDownload();
      else this.reload();
      return;
    }
    void this.checkNow();
  }

  reload(): void {
    this.view?.location.reload();
  }

  openDownload(): void {
    const url = this.available()?.downloadUrl;
    if (!url || !this.view) return;
    const opened = this.view.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) this.view.location.href = url;
  }

  async checkNow(): Promise<void> {
    if (this.checking()) return;
    this.checking.set(true);
    try {
      const current = await this.ready;
      if (!current) return;
      const update = this.native ? await this.latestFromGitHub() : await this.deployedUpdate();
      this.latest.set(update);
      const checked = new Date();
      this.lastChecked.set(checked);
      this.storage.set('provender.updates.lastChecked', checked.toISOString());
    } catch {
      // Keep the previous state; the next automatic or manual check can retry.
    } finally {
      this.checking.set(false);
    }
  }

  private async maybeAutoCheck(force = false): Promise<void> {
    if (this.checking()) return;
    if (!force && !this.automatic()) return;
    const last = this.lastChecked();
    const dueMs = this.native ? ANDROID_CHECK_MS : WEB_CHECK_MS;
    if (!force && last && this.latest() && Date.now() - last.getTime() < dueMs) return;
    await this.checkNow();
  }

  private async latestFromGitHub(): Promise<AvailableUpdate | null> {
    const releases = await this.fetcher.releases(this.prereleases());
    const parsed = releases
      .map(parseRelease)
      .filter((update): update is AvailableUpdate => update !== null)
      .sort((a, b) => compareVersions(b.version, a.version) ?? 0);
    return parsed[0] ?? null;
  }

  private async deployedUpdate(): Promise<AvailableUpdate | null> {
    const deployed = await this.fetcher.deployedVersion();
    if (!deployed) return null;
    const release = parseRelease(await this.fetcher.releaseByTag(`v${deployed}`));
    return release
      ? { ...release, version: deployed }
      : { version: deployed, notes: [], prerelease: false };
  }
}
