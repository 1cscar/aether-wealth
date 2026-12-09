import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_DIR = path.resolve(__dirname, '../..');
const APP_ROOT = path.resolve(SERVER_DIR, '..');
const REPO_SLUG = '1cscar/aether-wealth';

export interface VersionCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseNotes: string;
  releaseUrl: string;
  publishedAt: string;
  assetName: string;
  assetUrl: string;
  canAutoUpdate: boolean;
  checkError?: string;
}

export function getCurrentVersion(): string {
  try {
    const pkgPath = path.join(SERVER_DIR, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    return pkg.version || '1.1.0';
  } catch {
    return '1.1.0';
  }
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

let cachedCheck: { at: number; data: VersionCheckResult } | null = null;

export async function checkForUpdate(force = false): Promise<VersionCheckResult> {
  const currentVersion = getCurrentVersion();
  if (!force && cachedCheck && Date.now() - cachedCheck.at < 5 * 60_000) {
    return cachedCheck.data;
  }

  const targetAsset = process.platform === 'win32' ? 'AetherWealth-Windows.zip' : 'AetherWealth-macOS.zip';

  try {
    const res = await fetch(`https://api.github.com/repos/${REPO_SLUG}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'AetherWealth-Updater',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const rel = (await res.json()) as {
      tag_name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      assets?: Array<{ name: string; browser_download_url: string }>;
    };

    const latestVersion = (rel.tag_name || currentVersion).replace(/^v/i, '');
    const asset = rel.assets?.find((a) => a.name === targetAsset);
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;

    const result: VersionCheckResult = {
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseNotes: rel.body || '',
      releaseUrl: rel.html_url || `https://github.com/${REPO_SLUG}/releases`,
      publishedAt: rel.published_at || '',
      assetName: asset?.name || targetAsset,
      assetUrl: asset?.browser_download_url || '',
      canAutoUpdate: Boolean(asset?.browser_download_url && fs.existsSync(path.join(SERVER_DIR, 'dist'))),
    };
    cachedCheck = { at: Date.now(), data: result };
    return result;
  } catch (err) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      releaseNotes: '',
      releaseUrl: `https://github.com/${REPO_SLUG}/releases`,
      publishedAt: '',
      assetName: targetAsset,
      assetUrl: '',
      canAutoUpdate: false,
      checkError: err instanceof Error ? err.message : '檢查版本失敗',
    };
  }
}

function copyDirRecursive(src: string, dest: string) {
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

export async function performSelfUpdate(): Promise<{ started: boolean; targetVersion: string; message: string }> {
  const check = await checkForUpdate(true);
  if (!check.hasUpdate || !check.assetUrl) {
    throw new Error('目前已是最新版本，或找不到對應平台更新檔');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aetherwealth-update-'));
  const zipPath = path.join(tmpDir, check.assetName);
  const extractDir = path.join(tmpDir, 'extracted');
  fs.mkdirSync(extractDir, { recursive: true });

  const dlRes = await fetch(check.assetUrl, {
    headers: { 'User-Agent': 'AetherWealth-Updater' },
  });
  if (!dlRes.ok) {
    throw new Error(`下載更新套件失敗 (HTTP ${dlRes.status})`);
  }
  const buf = Buffer.from(await dlRes.arrayBuffer());
  fs.writeFileSync(zipPath, buf);

  if (process.platform === 'win32') {
    await execFileAsync('powershell', [
      '-NoProfile',
      '-Command',
      `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
    ]);
  } else {
    await execFileAsync('unzip', ['-oq', zipPath, '-d', extractDir]);
  }

  // Locate extracted app root (macOS: AetherWealth.app/Contents/Resources/app, Windows: AetherWealth-Windows/app)
  const macAppPayload = path.join(extractDir, 'AetherWealth.app', 'Contents', 'Resources', 'app');
  const winAppPayload = path.join(extractDir, 'AetherWealth-Windows', 'app');
  const payloadRoot = fs.existsSync(macAppPayload)
    ? macAppPayload
    : fs.existsSync(winAppPayload)
      ? winAppPayload
      : null;

  if (!payloadRoot || !fs.existsSync(path.join(payloadRoot, 'server', 'dist'))) {
    throw new Error('更新套件格式不符預期，請前往 Releases 手動下載');
  }

  // Overwrite server/dist, server/package.json, server/node_modules, client/dist
  // Never touch DATA_DIR (local-account.json / portfolio.db / account.enc.json remain intact)
  copyDirRecursive(path.join(payloadRoot, 'server', 'dist'), path.join(SERVER_DIR, 'dist'));
  fs.copyFileSync(path.join(payloadRoot, 'server', 'package.json'), path.join(SERVER_DIR, 'package.json'));
  if (fs.existsSync(path.join(payloadRoot, 'server', 'node_modules'))) {
    copyDirRecursive(path.join(payloadRoot, 'server', 'node_modules'), path.join(SERVER_DIR, 'node_modules'));
  }
  if (fs.existsSync(path.join(payloadRoot, 'client', 'dist'))) {
    copyDirRecursive(path.join(payloadRoot, 'client', 'dist'), path.join(APP_ROOT, 'client', 'dist'));
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
  cachedCheck = null;

  // Schedule clean restart of the server process
  const entryScript = path.join(SERVER_DIR, 'dist', 'index.js');
  setTimeout(() => {
    const child = spawn(process.execPath, [entryScript], {
      cwd: SERVER_DIR,
      env: process.env,
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    process.exit(0);
  }, 800);

  return {
    started: true,
    targetVersion: check.latestVersion,
    message: `已下載並套用 v${check.latestVersion}，正在自動重啟服務...`,
  };
}
