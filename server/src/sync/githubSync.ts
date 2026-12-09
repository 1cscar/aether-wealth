import {
  clearCredentials,
  getCredentialFilePath,
  loadCredentials,
  saveCredentials,
  StoredAccountCredentials,
} from '../auth/credentialStore.js';
import { repository } from '../db/repository.js';
import type { QuoteEngine } from '../engine/quoteEngine.js';
import { mergeSnapshots, SyncSnapshot } from './mergeEngine.js';

const GIST_FILENAME = 'aetherwealth-sync-v1.json';
const GIST_DESCRIPTION = 'AetherWealth Unified Sync Vault (Private)';

interface GitHubGistFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

interface GitHubGistResponse {
  id: string;
  description?: string;
  public?: boolean;
  updated_at?: string;
  history?: Array<{ version: string }>;
  files?: Record<string, GitHubGistFile>;
}

export interface AccountStatusResponse {
  loggedIn: boolean;
  provider: 'github' | null;
  username: string;
  name: string;
  avatarUrl: string;
  gistId: string;
  credentialPath: string;
  syncing: boolean;
  lastSyncedAt: number | null;
  lastError: string | null;
  lastStats: {
    holdingsCount: number;
    transactionsCount: number;
    conflictsResolved: number;
  } | null;
}

function ghHeaders(token: string) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'AetherWealth-Sync/1.0',
  };
}

export class GitHubSyncService {
  private syncing = false;
  private lastSyncedAt: number | null = null;
  private lastError: string | null = null;
  private lastStats: AccountStatusResponse['lastStats'] = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private quoteEngine: QuoteEngine | null = null;

  public attachQuoteEngine(engine: QuoteEngine) {
    this.quoteEngine = engine;
  }

  public startAutoSync(engine: QuoteEngine) {
    this.quoteEngine = engine;
    if (loadCredentials()) {
      this.syncNow().catch(() => {});
    }
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (loadCredentials() && !this.syncing) {
        this.syncNow().catch(() => {});
      }
    }, 45_000);
  }

  public scheduleSync() {
    if (!loadCredentials() || !this.quoteEngine) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.syncNow().catch(() => {});
    }, 2000);
  }

  public getStatus(): AccountStatusResponse {
    const creds = loadCredentials();
    return {
      loggedIn: Boolean(creds?.token),
      provider: creds ? 'github' : null,
      username: creds?.username || '',
      name: creds?.name || '',
      avatarUrl: creds?.avatarUrl || '',
      gistId: creds?.gistId || '',
      credentialPath: getCredentialFilePath(),
      syncing: this.syncing,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
      lastStats: this.lastStats,
    };
  }

  private async fetchGistContent(gistId: string, token: string): Promise<{
    snapshot: SyncSnapshot | null;
    version: string;
  }> {
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      headers: ghHeaders(token),
    });
    if (!res.ok) {
      throw new Error(`讀取雲端同步空間失敗 (HTTP ${res.status})`);
    }
    const gist = (await res.json()) as GitHubGistResponse;
    const version = gist.history?.[0]?.version || gist.updated_at || '';
    const file = gist.files?.[GIST_FILENAME];
    if (!file) {
      return { snapshot: null, version };
    }

    let rawContent = file.content || '';
    if (file.truncated && file.raw_url) {
      const rawRes = await fetch(file.raw_url, { headers: ghHeaders(token) });
      if (rawRes.ok) {
        rawContent = await rawRes.text();
      }
    }

    if (!rawContent.trim()) return { snapshot: null, version };
    try {
      const parsed = JSON.parse(rawContent) as SyncSnapshot;
      if (parsed && parsed.schemaVersion === 1) {
        return { snapshot: parsed, version };
      }
      return { snapshot: null, version };
    } catch {
      return { snapshot: null, version };
    }
  }

  private async findOrCreateSyncGist(token: string, initialSnapshot: SyncSnapshot): Promise<string> {
    const listRes = await fetch('https://api.github.com/gists?per_page=100', {
      headers: ghHeaders(token),
    });
    if (listRes.ok) {
      const gists = (await listRes.json()) as GitHubGistResponse[];
      const matched = gists.find(
        (g) => g.files?.[GIST_FILENAME] || g.description === GIST_DESCRIPTION,
      );
      if (matched) return matched.id;
    }

    const createRes = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers: {
        ...ghHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        public: false,
        files: {
          [GIST_FILENAME]: {
            content: JSON.stringify(initialSnapshot, null, 2),
          },
        },
      }),
    });

    if (!createRes.ok) {
      const errTxt = await createRes.text();
      throw new Error(`無法建立私密 Gist（請確認 Token 具備 gist 權限）: ${errTxt.slice(0, 180)}`);
    }

    const created = (await createRes.json()) as GitHubGistResponse;
    return created.id;
  }

  public async loginWithGithubToken(rawToken: string): Promise<AccountStatusResponse> {
    const token = rawToken.trim().replace(/^Bearer\s+/i, '');
    if (!token) throw new Error('請輸入有效的 GitHub Token');

    const userRes = await fetch('https://api.github.com/user', {
      headers: ghHeaders(token),
    });
    if (!userRes.ok) {
      throw new Error(`GitHub 登入驗證失敗 (HTTP ${userRes.status})，請確認 Token 是否有效`);
    }
    const user = (await userRes.json()) as {
      login: string;
      name?: string;
      avatar_url?: string;
    };

    const localSnap = repository.exportSyncSnapshot(
      this.quoteEngine?.getAllQuotes() || {},
      this.quoteEngine?.getFxRate() || 32.5,
    );
    const gistId = await this.findOrCreateSyncGist(token, localSnap);

    const creds: StoredAccountCredentials = {
      provider: 'github',
      token,
      username: user.login,
      name: user.name || user.login,
      avatarUrl: user.avatar_url || '',
      gistId,
      savedAt: new Date().toISOString(),
    };
    saveCredentials(creds);
    this.lastError = null;

    await this.syncNow();
    return this.getStatus();
  }

  public async syncNow(): Promise<AccountStatusResponse> {
    const creds = loadCredentials();
    if (!creds?.token || !creds?.gistId) {
      throw new Error('尚未登入統一同步帳號');
    }
    if (this.syncing) {
      return this.getStatus();
    }

    this.syncing = true;
    this.lastError = null;

    try {
      let attempts = 0;
      while (attempts < 3) {
        attempts += 1;
        const { snapshot: remoteSnap, version: beforeVersion } = await this.fetchGistContent(
          creds.gistId,
          creds.token,
        );

        const localSnap = repository.exportSyncSnapshot(
          this.quoteEngine?.getAllQuotes() || {},
          this.quoteEngine?.getFxRate() || 32.5,
        );

        const { merged, stats } = mergeSnapshots(localSnap, remoteSnap);
        repository.applyMergedSnapshot(merged);
        if (this.quoteEngine) {
          this.quoteEngine.setBroadcastInterval(repository.getSettings().refresh_interval_ms);
          await this.quoteEngine.syncSubscriptions();
        }

        if (stats.changedRemote || !remoteSnap) {
          // Re-check remote version immediately before write to prevent concurrent race conflict
          const { version: latestVersion } = await this.fetchGistContent(creds.gistId, creds.token);
          if (beforeVersion && latestVersion && latestVersion !== beforeVersion && attempts < 3) {
            continue;
          }

          const patchRes = await fetch(
            `https://api.github.com/gists/${encodeURIComponent(creds.gistId)}`,
            {
              method: 'PATCH',
              headers: {
                ...ghHeaders(creds.token),
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                files: {
                  [GIST_FILENAME]: {
                    content: JSON.stringify(merged, null, 2),
                  },
                },
              }),
            },
          );

          if (!patchRes.ok) {
            const errTxt = await patchRes.text();
            throw new Error(`上傳雲端失敗 (${patchRes.status}): ${errTxt.slice(0, 150)}`);
          }
        }

        this.lastSyncedAt = Date.now();
        this.lastStats = {
          holdingsCount: stats.holdingsCount,
          transactionsCount: stats.transactionsCount,
          conflictsResolved: stats.conflictsResolved,
        };
        break;
      }
      return this.getStatus();
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : '同步失敗';
      throw err;
    } finally {
      this.syncing = false;
    }
  }

  public logout(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    clearCredentials();
    this.lastSyncedAt = null;
    this.lastError = null;
    this.lastStats = null;
  }
}

export const githubSync = new GitHubSyncService();
