import {
  AccountStatus,
  AppSettings,
  AssetCategory,
  CurrencyCode,
  HistoricalPoint,
  HistoryRange,
  Holding,
  LiveQuote,
  SearchResult,
  Transaction,
  TxType,
} from '../types';
import { makeQuoteKey } from '../utils/format';

const GIST_FILENAME = 'aetherwealth-sync-v1.json';
const GIST_DESCRIPTION = 'AetherWealth Unified Sync Vault (Private)';
const ACTIVE_SPACE_KEY = 'aetherwealth_active_space_v1';

export const CLOUD_APP_URL = 'https://1cscar.github.io/aether-wealth/';

export function getActiveSpaceId(): string {
  if (typeof window === 'undefined') return 'default';
  const params = new URLSearchParams(window.location.search);
  const urlSpace = params.get('space')?.trim();
  if (urlSpace && /^[a-zA-Z0-9_-]{4,32}$/.test(urlSpace)) {
    localStorage.setItem(ACTIVE_SPACE_KEY, urlSpace);
    return urlSpace;
  }
  return localStorage.getItem(ACTIVE_SPACE_KEY) || 'default';
}

export function setActiveSpaceId(spaceId: string): void {
  if (typeof window !== 'undefined' && spaceId) {
    localStorage.setItem(ACTIVE_SPACE_KEY, spaceId);
  }
}

export function buildPersonalCloudUrl(username?: string, spaceId?: string): string {
  if (!username || !spaceId) return CLOUD_APP_URL;
  const params = new URLSearchParams({ u: username, space: spaceId });
  return `${CLOUD_APP_URL}?${params.toString()}`;
}

export function encodeBase64UrlUtf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBase64UrlUtf8(b64url: string): string {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

interface PairingPayload {
  v: number;
  u: string;
  n?: string;
  a?: string;
  s: string;
  g?: {
    t: string;
    id: string;
    gu?: string;
    gn?: string;
    ga?: string;
  };
  snap?: SyncSnapshot;
}

export function bootstrapPairingFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash || '';
  if (!hash.includes('pair=')) return false;
  const match = hash.match(/[#&]pair=([^&]+)/);
  if (!match || !match[1]) return false;

  try {
    const json = decodeBase64UrlUtf8(match[1]);
    const payload = JSON.parse(json) as PairingPayload;
    if (!payload || payload.v !== 1 || !payload.u || !payload.s) return false;

    setActiveSpaceId(payload.s);

    const accountKey = `aetherwealth_local_account_v1:${payload.s}`;
    let existing: Record<string, unknown> | null = null;
    try {
      const rawAcc = localStorage.getItem(accountKey);
      existing = rawAcc ? (JSON.parse(rawAcc) as Record<string, unknown>) : null;
    } catch {
      existing = null;
    }

    const nextAccount = {
      accountId: (existing?.accountId as string) || `paired_${payload.s}`,
      spaceId: payload.s,
      username: payload.u,
      nickname: payload.n || (existing?.nickname as string) || payload.u,
      avatarDataUrl: payload.a || (existing?.avatarDataUrl as string) || '',
      passwordHash: (existing?.passwordHash as string) || '',
      loggedIn: true,
      linkedFromUrl: true,
      createdAt: (existing?.createdAt as string) || new Date().toISOString(),
    };
    localStorage.setItem(accountKey, JSON.stringify(nextAccount));

    if (payload.g?.t && payload.g?.id) {
      const credsKey = `aetherwealth_cloud_creds_v1:${payload.s}`;
      const creds: CloudCreds = {
        token: payload.g.t,
        gistId: payload.g.id,
        username: payload.g.gu || payload.u,
        name: payload.g.gn || payload.g.gu || payload.n || payload.u,
        avatarUrl: payload.g.ga || '',
      };
      localStorage.setItem(credsKey, JSON.stringify(creds));
    }

    if (payload.snap && payload.snap.schemaVersion === 1) {
      const vaultKey = `aetherwealth_cloud_vault_v1:${payload.s}`;
      let existingSnap: SyncSnapshot | null = null;
      try {
        const rawVault = localStorage.getItem(vaultKey);
        if (rawVault) {
          const parsed = JSON.parse(rawVault) as SyncSnapshot;
          if (parsed && parsed.schemaVersion === 1) existingSnap = parsed;
        }
      } catch {
        existingSnap = null;
      }
      const { merged } = mergeSnapshots(existingSnap || defaultSnapshot(), payload.snap);
      localStorage.setItem(vaultKey, JSON.stringify(merged));
    }

    const nextParams = new URLSearchParams(window.location.search);
    nextParams.set('u', payload.u);
    nextParams.set('space', payload.s);
    window.history.replaceState({}, '', `${window.location.pathname}?${nextParams.toString()}`);
    return true;
  } catch {
    return false;
  }
}

function getVaultKey(): string {
  return `aetherwealth_cloud_vault_v1:${getActiveSpaceId()}`;
}

function getCredsKey(): string {
  return `aetherwealth_cloud_creds_v1:${getActiveSpaceId()}`;
}

interface SyncCategory extends AssetCategory {
  sync_id: string;
  updated_at_ms: number;
  deleted_at_ms: number;
}

interface SyncHolding {
  sync_id: string;
  symbol: string;
  display_name: string;
  category_id: string;
  market: string;
  quote_currency: CurrencyCode;
  quantity: number;
  avg_cost: number;
  manual_price: number | null;
  logo_url: string;
  notes: string;
  created_at: string;
  updated_at: string;
  updated_at_ms: number;
  deleted_at_ms: number;
}

interface SyncTransaction {
  sync_id: string;
  holding_sync_id: string | null;
  tx_type: TxType;
  symbol: string | null;
  category_id: string | null;
  quantity: number;
  unit_price: number;
  fee: number;
  total_amount: number;
  currency: CurrencyCode;
  expense_category: string | null;
  note: string;
  tx_date: string;
  created_at: string;
  updated_at_ms: number;
  deleted_at_ms: number;
}

interface SyncSettingEntry {
  value: string;
  updated_at_ms: number;
}

export interface SyncSnapshot {
  schemaVersion: 1;
  deviceId: string;
  syncedAt: number;
  fxRate: number;
  categories: SyncCategory[];
  holdings: SyncHolding[];
  transactions: SyncTransaction[];
  settings: Record<string, SyncSettingEntry>;
  quoteCache: Record<string, LiveQuote>;
}

interface CloudCreds {
  token: string;
  username: string;
  name: string;
  avatarUrl: string;
  gistId: string;
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function defaultSnapshot(): SyncSnapshot {
  const nowMs = 1; // low initial timestamp so cloud data always wins over fresh browser empty state
  return {
    schemaVersion: 1,
    deviceId: uuid(),
    syncedAt: 0,
    fxRate: 32.5,
    categories: [
      { id: 'tw_stock', name: '台股', quote_provider: 'twse', default_currency: 'TWD', color: '#5e6ad2', is_enabled: 1, sort_order: 1, sync_id: 'cat:tw_stock', updated_at_ms: nowMs, deleted_at_ms: 0 },
      { id: 'us_stock', name: '美股', quote_provider: 'yahoo', default_currency: 'USD', color: '#38bdf8', is_enabled: 1, sort_order: 2, sync_id: 'cat:us_stock', updated_at_ms: nowMs, deleted_at_ms: 0 },
      { id: 'crypto', name: '加密貨幣', quote_provider: 'binance', default_currency: 'USDT', color: '#a78bfa', is_enabled: 1, sort_order: 3, sync_id: 'cat:crypto', updated_at_ms: nowMs, deleted_at_ms: 0 },
      { id: 'cash', name: '現金與其他', quote_provider: 'manual', default_currency: 'TWD', color: '#949ba8', is_enabled: 1, sort_order: 4, sync_id: 'cat:cash', updated_at_ms: nowMs, deleted_at_ms: 0 },
    ],
    holdings: [],
    transactions: [],
    settings: {
      display_currency: { value: 'TWD', updated_at_ms: nowMs },
      color_scheme: { value: 'us', updated_at_ms: nowMs },
      refresh_interval_ms: { value: '200', updated_at_ms: nowMs },
      theme: { value: 'black', updated_at_ms: nowMs },
    },
    quoteCache: {},
  };
}

function loadVault(): SyncSnapshot {
  try {
    const raw = localStorage.getItem(getVaultKey());
    if (!raw) return defaultSnapshot();
    const parsed = JSON.parse(raw) as SyncSnapshot;
    if (parsed && parsed.schemaVersion === 1) return parsed;
  } catch {
    // ignore parse failure
  }
  return defaultSnapshot();
}

function saveVault(snap: SyncSnapshot): void {
  localStorage.setItem(getVaultKey(), JSON.stringify(snap));
}

function loadCloudCreds(): CloudCreds | null {
  try {
    const raw = localStorage.getItem(getCredsKey());
    if (!raw) return null;
    return JSON.parse(raw) as CloudCreds;
  } catch {
    return null;
  }
}

function saveCloudCreds(creds: CloudCreds | null): void {
  if (!creds) {
    localStorage.removeItem(getCredsKey());
  } else {
    localStorage.setItem(getCredsKey(), JSON.stringify(creds));
  }
}

function ghHeaders(token: string) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function recordTs(item: { updated_at_ms: number; deleted_at_ms: number }): number {
  return Math.max(item.updated_at_ms || 0, item.deleted_at_ms || 0);
}

function mergeListByKey<T extends { updated_at_ms: number; deleted_at_ms: number }>(
  localList: T[],
  remoteList: T[],
  getKey: (item: T) => string,
): { merged: T[]; conflicts: number } {
  const map = new Map<string, T>();
  let conflicts = 0;

  for (const item of remoteList) map.set(getKey(item), item);
  for (const localItem of localList) {
    const k = getKey(localItem);
    const remoteItem = map.get(k);
    if (!remoteItem) {
      map.set(k, localItem);
      continue;
    }
    const lt = recordTs(localItem);
    const rt = recordTs(remoteItem);
    if (lt !== rt) conflicts += 1;
    if (lt >= rt) {
      map.set(k, localItem);
    }
  }
  return { merged: Array.from(map.values()), conflicts };
}

function mergeSnapshots(local: SyncSnapshot, remote: SyncSnapshot | null) {
  if (!remote) {
    return {
      merged: { ...local, syncedAt: Date.now() },
      conflictsResolved: 0,
      changedRemote: true,
    };
  }

  const catRes = mergeListByKey(local.categories || [], remote.categories || [], (c) => c.id);
  const holdRes = mergeListByKey(
    local.holdings || [],
    remote.holdings || [],
    (h) => `${h.category_id}:${h.symbol.toUpperCase()}`,
  );
  const txRes = mergeListByKey(local.transactions || [], remote.transactions || [], (t) => t.sync_id);

  const mergedSettings: Record<string, SyncSettingEntry> = { ...(remote.settings || {}) };
  let settingsConflicts = 0;
  for (const [k, lEntry] of Object.entries(local.settings || {})) {
    const rEntry = mergedSettings[k];
    if (!rEntry || (lEntry.updated_at_ms || 0) >= (rEntry.updated_at_ms || 0)) {
      if (rEntry && lEntry.value !== rEntry.value) settingsConflicts += 1;
      mergedSettings[k] = lEntry;
    } else {
      settingsConflicts += 1;
    }
  }

  const mergedQuotes: Record<string, LiveQuote> = { ...(remote.quoteCache || {}) };
  for (const [k, q] of Object.entries(local.quoteCache || {})) {
    const rq = mergedQuotes[k];
    if (!rq || (q.updatedAt || 0) >= (rq.updatedAt || 0)) {
      mergedQuotes[k] = q;
    }
  }

  const merged: SyncSnapshot = {
    schemaVersion: 1,
    deviceId: local.deviceId,
    syncedAt: Date.now(),
    fxRate: remote.fxRate > 15 ? remote.fxRate : local.fxRate || 32.5,
    categories: catRes.merged,
    holdings: holdRes.merged,
    transactions: txRes.merged,
    settings: mergedSettings,
    quoteCache: mergedQuotes,
  };

  const remoteFp = JSON.stringify({ c: remote.categories, h: remote.holdings, t: remote.transactions, s: remote.settings });
  const mergedFp = JSON.stringify({ c: merged.categories, h: merged.holdings, t: merged.transactions, s: merged.settings });

  return {
    merged,
    conflictsResolved: catRes.conflicts + holdRes.conflicts + txRes.conflicts + settingsConflicts,
    changedRemote: remoteFp !== mergedFp,
  };
}

let lastSyncedAt: number | null = null;
let lastError: string | null = null;
let lastStats: AccountStatus['lastStats'] = null;
let syncing = false;

export const cloudClient = {
  loadVault,

  getReadState(): {
    categories: AssetCategory[];
    holdings: Holding[];
    transactions: Transaction[];
    settings: AppSettings;
    quoteCache: Record<string, LiveQuote>;
    fxRate: number;
  } {
    const snap = loadVault();
    const activeHoldings = snap.holdings.filter((h) => h.deleted_at_ms === 0);
    const syncToNumId = new Map<string, number>();
    const holdings: Holding[] = activeHoldings.map((h, idx) => {
      const id = idx + 1;
      syncToNumId.set(h.sync_id, id);
      return {
        id,
        symbol: h.symbol,
        display_name: h.display_name,
        category_id: h.category_id,
        market: h.market,
        quote_currency: h.quote_currency,
        quantity: h.quantity,
        avg_cost: h.avg_cost,
        manual_price: h.manual_price,
        logo_url: h.logo_url,
        notes: h.notes,
        created_at: h.created_at,
        updated_at: h.updated_at,
      };
    });

    const transactions: Transaction[] = snap.transactions
      .filter((t) => t.deleted_at_ms === 0)
      .sort((a, b) => (b.tx_date || '').localeCompare(a.tx_date || ''))
      .map((t, idx) => ({
        id: idx + 1,
        holding_id: t.holding_sync_id ? syncToNumId.get(t.holding_sync_id) ?? null : null,
        tx_type: t.tx_type,
        symbol: t.symbol,
        category_id: t.category_id,
        quantity: t.quantity,
        unit_price: t.unit_price,
        fee: t.fee,
        total_amount: t.total_amount,
        currency: t.currency,
        expense_category: t.expense_category,
        note: t.note,
        tx_date: t.tx_date,
        created_at: t.created_at,
      }));

    const s = snap.settings;
    const settings: AppSettings = {
      display_currency: s.display_currency?.value === 'USD' ? 'USD' : 'TWD',
      color_scheme: s.color_scheme?.value === 'tw' ? 'tw' : 'us',
      refresh_interval_ms: Math.max(200, Number(s.refresh_interval_ms?.value || 200)),
      theme: s.theme?.value === 'light' ? 'light' : 'black',
    };

    return {
      categories: snap.categories.filter((c) => c.deleted_at_ms === 0 && c.is_enabled === 1),
      holdings,
      transactions,
      settings,
      quoteCache: snap.quoteCache || {},
      fxRate: snap.fxRate || 32.5,
    };
  },

  addHolding(input: {
    symbol: string;
    display_name: string;
    category_id: string;
    market?: string;
    quote_currency?: CurrencyCode;
    quantity: number;
    avg_cost: number;
    manual_price?: number | null;
    logo_url?: string;
    notes?: string;
  }) {
    const snap = loadVault();
    const now = new Date().toISOString();
    const nowMs = Date.now();
    let sym = input.symbol.trim().toUpperCase();
    if (input.category_id === 'crypto' && !sym.endsWith('USDT')) sym = `${sym}USDT`;
    if (input.category_id === 'tw_stock') sym = sym.replace(/\.TWO?$/i, '');

    const cat = snap.categories.find((c) => c.id === input.category_id);
    const currency = input.quote_currency || cat?.default_currency || 'USD';

    const existing = snap.holdings.find(
      (h) => h.deleted_at_ms === 0 && h.category_id === input.category_id && h.symbol === sym,
    );

    let holdingSyncId: string;
    if (existing) {
      const newQty = existing.quantity + input.quantity;
      existing.avg_cost =
        newQty > 0
          ? (existing.quantity * existing.avg_cost + input.quantity * input.avg_cost) / newQty
          : input.avg_cost;
      existing.quantity = newQty;
      existing.display_name = input.display_name || existing.display_name;
      if (input.logo_url) existing.logo_url = input.logo_url;
      existing.updated_at = now;
      existing.updated_at_ms = nowMs;
      holdingSyncId = existing.sync_id;
    } else {
      holdingSyncId = uuid();
      snap.holdings.push({
        sync_id: holdingSyncId,
        symbol: sym,
        display_name: input.display_name || sym,
        category_id: input.category_id,
        market: input.market || '',
        quote_currency: currency,
        quantity: input.quantity,
        avg_cost: input.avg_cost,
        manual_price: input.manual_price ?? null,
        logo_url: input.logo_url || '',
        notes: input.notes || '',
        created_at: now,
        updated_at: now,
        updated_at_ms: nowMs,
        deleted_at_ms: 0,
      });
    }

    if (input.category_id !== 'cash') {
      snap.transactions.push({
        sync_id: uuid(),
        holding_sync_id: holdingSyncId,
        tx_type: 'buy',
        symbol: sym,
        category_id: input.category_id,
        quantity: input.quantity,
        unit_price: input.avg_cost,
        fee: 0,
        total_amount: input.quantity * input.avg_cost,
        currency,
        expense_category: null,
        note: input.notes || (existing ? '加碼買入' : '初始建倉'),
        tx_date: now.slice(0, 10),
        created_at: now,
        updated_at_ms: nowMs,
        deleted_at_ms: 0,
      });
    }
    saveVault(snap);
  },

  updateHolding(symbol: string, categoryId: string, patch: Partial<Holding>) {
    const snap = loadVault();
    const target = snap.holdings.find(
      (h) => h.deleted_at_ms === 0 && h.category_id === categoryId && h.symbol === symbol,
    );
    if (!target) return;
    Object.assign(target, patch, {
      updated_at: new Date().toISOString(),
      updated_at_ms: Date.now(),
    });
    saveVault(snap);
  },

  deleteHolding(symbol: string, categoryId: string) {
    const snap = loadVault();
    const target = snap.holdings.find(
      (h) => h.deleted_at_ms === 0 && h.category_id === categoryId && h.symbol === symbol,
    );
    if (!target) return;
    const nowMs = Date.now();
    target.deleted_at_ms = nowMs;
    target.updated_at_ms = nowMs;
    saveVault(snap);
  },

  addTransaction(input: {
    holdingSymbol?: string;
    holdingCategoryId?: string;
    tx_type: TxType;
    symbol?: string | null;
    category_id?: string | null;
    quantity?: number;
    unit_price?: number;
    fee?: number;
    total_amount?: number;
    currency: CurrencyCode;
    expense_category?: string | null;
    note?: string;
    tx_date?: string;
  }) {
    const snap = loadVault();
    const now = new Date().toISOString();
    const nowMs = Date.now();
    const qty = Number(input.quantity || 0);
    const px = Number(input.unit_price || 0);
    const fee = Number(input.fee || 0);
    const total =
      input.total_amount !== undefined && input.total_amount !== null
        ? Number(input.total_amount)
        : qty * px + (input.tx_type === 'buy' ? fee : -fee);

    let holdingSyncId: string | null = null;
    if (input.holdingSymbol && input.holdingCategoryId) {
      const h = snap.holdings.find(
        (x) => x.deleted_at_ms === 0 && x.symbol === input.holdingSymbol && x.category_id === input.holdingCategoryId,
      );
      if (h) {
        holdingSyncId = h.sync_id;
        if (input.tx_type === 'buy' && qty > 0) {
          const newQty = h.quantity + qty;
          h.avg_cost = newQty > 0 ? (h.quantity * h.avg_cost + qty * px + fee) / newQty : h.avg_cost;
          h.quantity = newQty;
          h.updated_at_ms = nowMs;
        } else if (input.tx_type === 'sell' && qty > 0) {
          h.quantity = Math.max(0, h.quantity - qty);
          h.updated_at_ms = nowMs;
        }
      }
    }

    snap.transactions.push({
      sync_id: uuid(),
      holding_sync_id: holdingSyncId,
      tx_type: input.tx_type,
      symbol: input.symbol ?? input.holdingSymbol ?? null,
      category_id: input.category_id ?? input.holdingCategoryId ?? null,
      quantity: qty,
      unit_price: px,
      fee,
      total_amount: total,
      currency: input.currency,
      expense_category: input.expense_category ?? null,
      note: input.note || '',
      tx_date: input.tx_date || now.slice(0, 10),
      created_at: now,
      updated_at_ms: nowMs,
      deleted_at_ms: 0,
    });
    saveVault(snap);
  },

  deleteTransaction(txDate: string, totalAmount: number, txType: string) {
    const snap = loadVault();
    const target = snap.transactions.find(
      (t) => t.deleted_at_ms === 0 && t.tx_date === txDate && t.total_amount === totalAmount && t.tx_type === txType,
    );
    if (!target) return;
    target.deleted_at_ms = Date.now();
    target.updated_at_ms = Date.now();
    saveVault(snap);
  },

  createCategory(input: {
    id: string;
    name: string;
    quote_provider: 'twse' | 'yahoo' | 'binance' | 'manual';
    default_currency: CurrencyCode;
    color: string;
  }) {
    const snap = loadVault();
    const cleanId = input.id.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const nowMs = Date.now();
    snap.categories.push({
      id: cleanId,
      name: input.name,
      quote_provider: input.quote_provider,
      default_currency: input.default_currency,
      color: input.color,
      is_enabled: 1,
      sort_order: snap.categories.length + 1,
      sync_id: `cat:${cleanId}`,
      updated_at_ms: nowMs,
      deleted_at_ms: 0,
    });
    saveVault(snap);
  },

  updateSettings(patch: Partial<AppSettings>) {
    const snap = loadVault();
    const nowMs = Date.now();
    if (patch.display_currency) snap.settings.display_currency = { value: patch.display_currency, updated_at_ms: nowMs };
    if (patch.color_scheme) snap.settings.color_scheme = { value: patch.color_scheme, updated_at_ms: nowMs };
    if (patch.theme) snap.settings.theme = { value: patch.theme, updated_at_ms: nowMs };
    if (patch.refresh_interval_ms !== undefined) {
      snap.settings.refresh_interval_ms = { value: String(patch.refresh_interval_ms), updated_at_ms: nowMs };
    }
    saveVault(snap);
  },

  getAccountStatus(): AccountStatus {
    const creds = loadCloudCreds();
    return {
      loggedIn: Boolean(creds?.token),
      provider: creds ? 'github' : null,
      username: creds?.username || '',
      name: creds?.name || '',
      avatarUrl: creds?.avatarUrl || '',
      gistId: creds?.gistId || '',
      credentialPath: 'Browser Encrypted Storage (localStorage)',
      syncing,
      lastSyncedAt,
      lastError,
      lastStats,
    };
  },

  async loginWithGithubToken(rawToken: string): Promise<AccountStatus> {
    const token = rawToken.trim().replace(/^Bearer\s+/i, '');
    if (!token) throw new Error('請輸入有效的 GitHub Token');

    const userRes = await fetch('https://api.github.com/user', { headers: ghHeaders(token) });
    if (!userRes.ok) throw new Error(`GitHub 登入驗證失敗 (${userRes.status})`);
    const user = (await userRes.json()) as { login: string; name?: string; avatar_url?: string };

    const listRes = await fetch('https://api.github.com/gists?per_page=100', { headers: ghHeaders(token) });
    let gistId = '';
    if (listRes.ok) {
      const gists = (await listRes.json()) as Array<{ id: string; description?: string; files?: Record<string, unknown> }>;
      const match = gists.find((g) => g.files?.[GIST_FILENAME] || g.description === GIST_DESCRIPTION);
      if (match) gistId = match.id;
    }

    if (!gistId) {
      const localSnap = loadVault();
      const createRes = await fetch('https://api.github.com/gists', {
        method: 'POST',
        headers: { ...ghHeaders(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: GIST_DESCRIPTION,
          public: false,
          files: { [GIST_FILENAME]: { content: JSON.stringify(localSnap, null, 2) } },
        }),
      });
      if (!createRes.ok) throw new Error('無法建立私密 Gist（請確認 Token 具備 gist 權限）');
      const created = (await createRes.json()) as { id: string };
      gistId = created.id;
    }

    saveCloudCreds({
      token,
      username: user.login,
      name: user.name || user.login,
      avatarUrl: user.avatar_url || '',
      gistId,
    });

    await this.syncNow();
    return this.getAccountStatus();
  },

  async syncNow(): Promise<AccountStatus> {
    const creds = loadCloudCreds();
    if (!creds?.token || !creds?.gistId) throw new Error('尚未登入統一同步帳號');
    if (syncing) return this.getAccountStatus();

    syncing = true;
    lastError = null;
    try {
      let attempts = 0;
      while (attempts < 3) {
        attempts += 1;
        const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(creds.gistId)}`, {
          headers: ghHeaders(creds.token),
        });
        if (!res.ok) throw new Error(`讀取雲端 Gist 失敗 (${res.status})`);
        const gist = (await res.json()) as {
          updated_at?: string;
          history?: Array<{ version: string }>;
          files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }>;
        };
        const beforeVersion = gist.history?.[0]?.version || gist.updated_at || '';
        const file = gist.files?.[GIST_FILENAME];
        let raw = file?.content || '';
        if (file?.truncated && file.raw_url) {
          const r = await fetch(file.raw_url, { headers: ghHeaders(creds.token) });
          if (r.ok) raw = await r.text();
        }
        let remoteSnap: SyncSnapshot | null = null;
        if (raw.trim()) {
          try {
            const p = JSON.parse(raw) as SyncSnapshot;
            if (p.schemaVersion === 1) remoteSnap = p;
          } catch {
            // ignore
          }
        }

        const localSnap = loadVault();
        const { merged, conflictsResolved, changedRemote } = mergeSnapshots(localSnap, remoteSnap);
        saveVault(merged);

        if (changedRemote || !remoteSnap) {
          const checkRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(creds.gistId)}`, {
            headers: ghHeaders(creds.token),
          });
          if (checkRes.ok) {
            const checkGist = (await checkRes.json()) as { updated_at?: string; history?: Array<{ version: string }> };
            const latestVer = checkGist.history?.[0]?.version || checkGist.updated_at || '';
            if (beforeVersion && latestVer && latestVer !== beforeVersion && attempts < 3) {
              continue;
            }
          }

          const patchRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(creds.gistId)}`, {
            method: 'PATCH',
            headers: { ...ghHeaders(creds.token), 'Content-Type': 'application/json' },
            body: JSON.stringify({ files: { [GIST_FILENAME]: { content: JSON.stringify(merged, null, 2) } } }),
          });
          if (!patchRes.ok) throw new Error(`同步上傳失敗 (${patchRes.status})`);
        }

        lastSyncedAt = Date.now();
        lastStats = {
          holdingsCount: merged.holdings.filter((h) => h.deleted_at_ms === 0).length,
          transactionsCount: merged.transactions.filter((t) => t.deleted_at_ms === 0).length,
          conflictsResolved,
        };
        break;
      }
      return this.getAccountStatus();
    } catch (err) {
      lastError = err instanceof Error ? err.message : '雲端同步失敗';
      throw err;
    } finally {
      syncing = false;
    }
  },

  logout() {
    saveCloudCreds(null);
    lastSyncedAt = null;
    lastError = null;
    lastStats = null;
  },

  async searchMarketCloud(q: string, categoryId?: string): Promise<SearchResult[]> {
    const clean = q.trim().toUpperCase();
    if (!clean) return [];
    if (categoryId === 'crypto' || !categoryId) {
      const sym = clean.endsWith('USDT') ? clean : `${clean}USDT`;
      try {
        const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`);
        if (res.ok) {
          const d = (await res.json()) as { lastPrice: string; priceChangePercent: string };
          const base = sym.replace(/USDT$/, '');
          return [
            {
              symbol: sym,
              name: `${base} (Binance)`,
              categoryId: 'crypto',
              market: 'BINANCE',
              currency: 'USDT',
              price: Number(d.lastPrice),
              changePercent: Number(d.priceChangePercent),
              logo_url: `https://s3-symbol-logo.tradingview.com/crypto/XTVC${base}--big.svg`,
            },
          ];
        }
      } catch {
        // ignore
      }
    }
    return [];
  },

  async fetchCryptoHistoryCloud(symbol: string, range: HistoryRange): Promise<HistoricalPoint[]> {
    const sym = symbol.trim().toUpperCase();
    const mapping: Record<HistoryRange, { interval: string; limit: number }> = {
      '1D': { interval: '15m', limit: 96 },
      '1W': { interval: '2h', limit: 84 },
      '1M': { interval: '1d', limit: 30 },
      '3M': { interval: '1d', limit: 90 },
      '1Y': { interval: '1w', limit: 52 },
      ALL: { interval: '1w', limit: 260 },
    };
    const cfg = mapping[range] || mapping['1M'];
    try {
      const res = await fetch(
        `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=${cfg.interval}&limit=${cfg.limit}`,
      );
      if (!res.ok) return [];
      const klines = (await res.json()) as Array<[number, string, string, string, string]>;
      return klines.map((k) => {
        const d = new Date(k[0]);
        return {
          time: k[0],
          label:
            range === '1D'
              ? d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
              : range === 'ALL'
                ? `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`
                : d.toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit' }),
          close: Number(k[4]),
        };
      });
    } catch {
      return [];
    }
  },

  async fetchPublicFxRate(): Promise<number | null> {
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD');
      if (!res.ok) return null;
      const d = (await res.json()) as { rates?: { TWD?: number } };
      return d.rates?.TWD && d.rates.TWD > 15 ? d.rates.TWD : null;
    } catch {
      return null;
    }
  },

  clearAll() {
    const snap = loadVault();
    const nowMs = Date.now();
    for (const h of snap.holdings) {
      if (h.deleted_at_ms === 0) {
        h.deleted_at_ms = nowMs;
        h.updated_at_ms = nowMs;
      }
    }
    for (const t of snap.transactions) {
      if (t.deleted_at_ms === 0) {
        t.deleted_at_ms = nowMs;
        t.updated_at_ms = nowMs;
      }
    }
    saveVault(snap);
  },

  buildPairingUrl(localAuth?: {
    username?: string;
    nickname?: string;
    avatarDataUrl?: string;
    spaceId?: string;
  }): string {
    const u = localAuth?.username || 'user';
    const s = localAuth?.spaceId || getActiveSpaceId();
    const baseUrl = buildPersonalCloudUrl(u, s);
    const creds = loadCloudCreds();
    const rawSnap = loadVault();
    const activeKeys = new Set(
      rawSnap.holdings
        .filter((h) => h.deleted_at_ms === 0)
        .map((h) => makeQuoteKey(h.category_id, h.symbol)),
    );
    const compactQuoteCache: Record<string, LiveQuote> = {};
    for (const [k, q] of Object.entries(rawSnap.quoteCache || {})) {
      if (activeKeys.has(k)) compactQuoteCache[k] = q;
    }
    const compactSnap: SyncSnapshot = { ...rawSnap, quoteCache: compactQuoteCache };
    const snapJsonLen = new TextEncoder().encode(JSON.stringify(compactSnap)).length;

    const payload: Record<string, unknown> = {
      v: 1,
      u,
      n: localAuth?.nickname || u,
      s,
    };
    if (localAuth?.avatarDataUrl && localAuth.avatarDataUrl.length <= 300) {
      payload.a = localAuth.avatarDataUrl;
    }
    if (creds?.token && creds?.gistId) {
      payload.g = {
        t: creds.token,
        id: creds.gistId,
        gu: creds.username,
        gn: creds.name,
        ga: creds.avatarUrl,
      };
    }
    if (!creds?.token || !creds?.gistId || snapJsonLen <= 10000) {
      payload.snap = compactSnap;
    }
    const encoded = encodeBase64UrlUtf8(JSON.stringify(payload));
    return `${baseUrl}#pair=${encoded}`;
  },

  getQuoteKey: makeQuoteKey,
};
