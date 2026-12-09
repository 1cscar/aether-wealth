import { VersionCheckResult } from '../types';

declare const __APP_VERSION__: string;

export const CURRENT_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : '1.2.0';

function parseSemver(v: string): [number, number, number] {
  const clean = v.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

interface WebVersionJson {
  version?: string;
  releaseUrl?: string;
  publishedAt?: string;
}

interface GithubReleaseJson {
  tag_name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
}

export async function checkWebVersionUpdate(): Promise<VersionCheckResult> {
  let latestVersion = CURRENT_VERSION;
  let releaseUrl = 'https://github.com/1cscar/aether-wealth/releases';
  let publishedAt = '';
  let releaseNotes = '';
  let anySucceeded = false;
  let swWaiting = false;

  const [localRes, ghRes, swWaitFlag] = await Promise.all([
    fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' })
      .then(async (r) => (r.ok ? ((await r.json()) as WebVersionJson) : null))
      .catch(() => null),
    fetch('https://api.github.com/repos/1cscar/aether-wealth/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then(async (r) => (r.ok ? ((await r.json()) as GithubReleaseJson) : null))
      .catch(() => null),
    (async () => {
      try {
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const reg of regs) {
            await reg.update().catch(() => {});
            if (reg.waiting || reg.installing) return true;
          }
        }
      } catch {
        // ignore sw errors
      }
      return false;
    })(),
  ]);

  swWaiting = swWaitFlag;

  if (localRes?.version) {
    anySucceeded = true;
    if (compareSemver(localRes.version, latestVersion) > 0) {
      latestVersion = localRes.version.replace(/^v/i, '');
    }
    if (localRes.releaseUrl) releaseUrl = localRes.releaseUrl;
    if (localRes.publishedAt) publishedAt = localRes.publishedAt;
  }

  if (ghRes?.tag_name) {
    anySucceeded = true;
    const ghVer = ghRes.tag_name.replace(/^v/i, '');
    if (compareSemver(ghVer, latestVersion) > 0) {
      latestVersion = ghVer;
      if (ghRes.html_url) releaseUrl = ghRes.html_url;
      if (ghRes.published_at) publishedAt = ghRes.published_at;
    }
    if (ghRes.body) releaseNotes = ghRes.body;
  }

  const hasNewerSemver = compareSemver(latestVersion, CURRENT_VERSION) > 0;

  return {
    currentVersion: CURRENT_VERSION,
    latestVersion,
    hasUpdate: hasNewerSemver || swWaiting,
    releaseNotes,
    releaseUrl,
    publishedAt,
    assetName: '',
    assetUrl: '',
    canAutoUpdate: true,
    checkError: anySucceeded ? undefined : '無法連線檢查最新版本，請稍後再試',
  };
}

export async function applyWebUpdate(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (reg) => {
          await reg.update().catch(() => {});
          await reg.unregister().catch(() => {});
        }),
      );
    }
  } catch {
    // ignore SW unregister errors
  }

  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
    }
  } catch {
    // ignore Cache Storage errors
  }

  const url = new URL(window.location.href);
  url.searchParams.set('_v', String(Date.now()));
  window.location.replace(url.toString());
}
