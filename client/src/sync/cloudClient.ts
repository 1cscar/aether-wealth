import {
  AccountStatus,
  AppSettings,
  AssetCategory,
  CurrencyCode,
  EnrichedHolding,
  HistoricalPoint,
  HistoryRange,
  Holding,
  HoldingDividendEstimate,
  LiveQuote,
  SearchResult,
  Transaction,
  TxType,
} from '../types';
import { makeQuoteKey } from '../utils/format';
import { getTodayDateStr } from '../utils/portfolioTimeline';
import { resolveTradingViewLogoClient } from '../utils/tradingviewLogo';

const GIST_FILENAME = 'aetherwealth-sync-v1.json';
const GIST_DESCRIPTION = 'AetherWealth Unified Sync Vault (Private)';
const VAULT_KEY = 'aetherwealth_cloud_vault_v1';
const CREDS_KEY = 'aetherwealth_cloud_creds_v1';

export const CLOUD_APP_URL = 'https://1cscar.github.io/aether-wealth/';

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
  u?: string;
  n?: string;
  s?: string;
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
    if (!payload || payload.v !== 1) return false;

    if (payload.g?.t && payload.g?.id) {
      const creds: CloudCreds = {
        token: payload.g.t,
        gistId: payload.g.id,
        username: payload.g.gu || payload.u || 'github-user',
        name: payload.g.gn || payload.g.gu || payload.n || payload.u || 'GitHub User',
        avatarUrl: payload.g.ga || '',
      };
      localStorage.setItem(CREDS_KEY, JSON.stringify(creds));
    }

    if (payload.snap && payload.snap.schemaVersion === 1) {
      const { merged } = mergeSnapshots(loadVault(), payload.snap);
      saveVault(merged);
    }

    window.history.replaceState({}, '', window.location.pathname);
    return true;
  } catch {
    return false;
  }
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
  last_tx_date?: string;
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
      { id: 'tw_stock', name: '台股', quote_provider: 'twse', default_currency: 'TWD', color: '#3264ff', is_enabled: 1, sort_order: 1, sync_id: 'cat:tw_stock', updated_at_ms: nowMs, deleted_at_ms: 0 },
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
    const raw = localStorage.getItem(VAULT_KEY) || localStorage.getItem(`${VAULT_KEY}:default`);
    if (!raw) return defaultSnapshot();
    const parsed = JSON.parse(raw) as SyncSnapshot;
    if (parsed && parsed.schemaVersion === 1) {
      for (const c of parsed.categories || []) {
        if (c.color && c.color.toLowerCase() === '#5e6ad2') {
          c.color = '#3264ff';
        }
      }
      return parsed;
    }
  } catch {
    // ignore parse failure
  }
  return defaultSnapshot();
}

function saveVault(snap: SyncSnapshot): void {
  localStorage.setItem(VAULT_KEY, JSON.stringify(snap));
}

interface TvScannerQuoteRow {
  tvSymbol: string;
  exchange: string;
  ticker: string;
  close: number;
  changePercent: number;
  changeAbs: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  currency: string;
  description: string;
  logoid?: string;
}

const US_EXCHANGES = ['NASDAQ', 'NYSE', 'AMEX', 'ARCA', 'CBOE'] as const;
const TW_EXCHANGES = ['TWSE', 'TPEX'] as const;

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 4500,
): Promise<Response> {
  const controller = new AbortController();
  const extSignal = init.signal;
  if (extSignal) {
    if (extSignal.aborted) {
      controller.abort();
    } else {
      extSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, {
      ...init,
      cache: init.cache ?? 'no-store',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchTradingViewScannerBatch(
  tvTickers: string[],
): Promise<TvScannerQuoteRow[]> {
  if (tvTickers.length === 0) return [];
  try {
    const res = await fetchWithTimeout(
      'https://scanner.tradingview.com/global/scan',
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          symbols: { tickers: tvTickers },
          columns: [
            'close',
            'change',
            'change_abs',
            'open',
            'high',
            'low',
            'volume',
            'currency',
            'description',
            'logoid',
          ],
        }),
      },
      4500,
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{ s?: string; d?: unknown[] }>;
    };
    const rows: TvScannerQuoteRow[] = [];
    for (const item of json.data || []) {
      if (!item?.s || !Array.isArray(item.d)) continue;
      const [exchange, ticker] = item.s.split(':');
      const d = item.d;
      const close = Number(d[0]);
      if (!Number.isFinite(close) || close <= 0) continue;
      const changePercent = Number(d[1] ?? 0) || 0;
      const changeAbs = Number(d[2] ?? 0) || 0;
      const open = Number(d[3] ?? close) || close;
      const high = Number(d[4] ?? close) || close;
      const low = Number(d[5] ?? close) || close;
      const volume = Number(d[6] ?? 0) || 0;
      const currency = typeof d[7] === 'string' ? d[7] : '';
      const description = typeof d[8] === 'string' ? d[8] : ticker || '';
      const logoid = typeof d[9] === 'string' && d[9] ? d[9] : undefined;
      rows.push({
        tvSymbol: item.s,
        exchange: exchange || '',
        ticker: ticker || '',
        close,
        changePercent,
        changeAbs,
        open,
        high,
        low,
        volume,
        currency,
        description,
        logoid,
      });
    }
    return rows;
  } catch {
    return [];
  }
}

function tvRowToLiveQuote(
  row: TvScannerQuoteRow,
  categoryId: 'tw_stock' | 'us_stock',
  symbol: string,
  displayName?: string,
  isLiveStream = false,
): LiveQuote {
  const prevClose =
    row.changeAbs !== 0
      ? row.close - row.changeAbs
      : row.changePercent !== 0 && 1 + row.changePercent / 100 !== 0
        ? row.close / (1 + row.changePercent / 100)
        : row.open || row.close;
  const change = row.changeAbs !== 0 ? row.changeAbs : row.close - prevClose;
  return {
    key: makeQuoteKey(categoryId, symbol),
    symbol,
    categoryId,
    name: displayName || row.description || symbol,
    price: row.close,
    prevClose,
    change,
    changePercent: row.changePercent,
    dayHigh: row.high,
    dayLow: row.low,
    volume: row.volume,
    currency: categoryId === 'tw_stock' ? 'TWD' : 'USD',
    provider: categoryId === 'tw_stock' ? 'twse' : 'yahoo',
    updatedAt: Date.now(),
    isLiveStream,
  };
}

function toCnyesSymbol(categoryId: 'tw_stock' | 'us_stock', symbol: string): string {
  const clean = symbol.trim().toUpperCase();
  if (categoryId === 'tw_stock') {
    return `TWS:${clean.replace(/\.TWO?$/i, '')}:STOCK`;
  }
  return `USS:${clean}:STOCK`;
}

async function fetchCnyesBatchQuotes(
  items: Array<{ symbol: string; category_id: 'tw_stock' | 'us_stock'; display_name?: string }>,
): Promise<Record<string, { quote: LiveQuote; cname?: string }>> {
  if (items.length === 0) return {};
  const cnyesList = items.map((it) => toCnyesSymbol(it.category_id, it.symbol));
  const byCnyes = new Map(
    items.map((it) => [toCnyesSymbol(it.category_id, it.symbol), it]),
  );
  try {
    const res = await fetchWithTimeout(
      `https://ws.api.cnyes.com/ws/api/v1/quote/quotes/${cnyesList.map(encodeURIComponent).join(',')}`,
      {},
      4500,
    );
    if (!res.ok) return {};
    const json = (await res.json()) as { data?: Array<Record<string, unknown>> };
    const out: Record<string, { quote: LiveQuote; cname?: string }> = {};
    const now = Date.now();
    for (const row of json.data || []) {
      const csym = typeof row['0'] === 'string' ? row['0'] : '';
      const meta = byCnyes.get(csym);
      if (!meta) continue;
      const price = Number(row['6']);
      if (!Number.isFinite(price) || price <= 0) continue;
      const prevCloseRaw = Number(row['21']);
      const changeRaw = typeof row['11'] === 'number' ? Number(row['11']) : NaN;
      const pctRaw = typeof row['56'] === 'number' ? Number(row['56']) : NaN;
      const prevClose =
        Number.isFinite(prevCloseRaw) && prevCloseRaw > 0 ? prevCloseRaw : price;
      const change = Number.isFinite(changeRaw) ? changeRaw : price - prevClose;
      const changePercent = Number.isFinite(pctRaw)
        ? pctRaw
        : prevClose > 0
          ? (change / prevClose) * 100
          : 0;
      const cname = typeof row['200009'] === 'string' && row['200009'] ? row['200009'] : undefined;
      const tsSec = typeof row['200007'] === 'number' ? Number(row['200007']) : 0;
      const key = makeQuoteKey(meta.category_id, meta.symbol);
      out[key] = {
        cname,
        quote: {
          key,
          symbol: meta.symbol,
          categoryId: meta.category_id,
          name: meta.display_name || cname || meta.symbol,
          price,
          prevClose,
          change,
          changePercent,
          dayHigh: Number(row['12']) > 0 ? Number(row['12']) : undefined,
          dayLow: Number(row['13']) > 0 ? Number(row['13']) : undefined,
          volume: Number(row['200013']) > 0 ? Number(row['200013']) : undefined,
          currency: meta.category_id === 'tw_stock' ? 'TWD' : 'USD',
          provider: meta.category_id === 'tw_stock' ? 'twse' : 'yahoo',
          updatedAt: now,
          sourceTimestamp: tsSec > 0 ? tsSec * 1000 : undefined,
          isLiveStream: true,
        },
      };
    }
    return out;
  } catch {
    return {};
  }
}

async function fetchCnyesHistory(
  symbol: string,
  categoryId: 'tw_stock' | 'us_stock',
  range: HistoryRange,
): Promise<HistoricalPoint[]> {
  const csym = toCnyesSymbol(categoryId, symbol);
  const nowSec = Math.floor(Date.now() / 1000);
  const resolution =
    range === '1D' ? (categoryId === 'tw_stock' ? '1' : '5') : range === 'ALL' ? 'W' : 'D';
  const lookbackDays: Record<HistoryRange, number> = {
    '1D': 4,
    '1W': 14,
    '1M': 35,
    '3M': 95,
    '1Y': 370,
    ALL: 1825,
  };
  const pastSec = nowSec - (lookbackDays[range] || 35) * 86400;
  try {
    const res = await fetch(
      `https://ws.api.cnyes.com/ws/api/v1/charting/history?resolution=${encodeURIComponent(resolution)}&symbol=${encodeURIComponent(csym)}&from=${nowSec}&to=${pastSec}`,
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: { t?: number[]; c?: number[] } | null;
    };
    const ts = json.data?.t || [];
    const closes = json.data?.c || [];
    const paired: Array<{ tSec: number; close: number }> = [];
    for (let i = 0; i < Math.min(ts.length, closes.length); i += 1) {
      const tSec = Number(ts[i]);
      const close = Number(closes[i]);
      if (Number.isFinite(tSec) && tSec > 0 && Number.isFinite(close) && close > 0) {
        paired.push({ tSec, close });
      }
    }
    if (paired.length === 0) return [];
    paired.sort((a, b) => a.tSec - b.tSec);

    let sliced = paired;
    if (range === '1D') {
      // Keep only the latest trading session (split at >4h overnight/weekend gap)
      let sessionStartIdx = 0;
      for (let i = paired.length - 1; i > 0; i -= 1) {
        if (paired[i].tSec - paired[i - 1].tSec > 4 * 3600) {
          sessionStartIdx = i;
          break;
        }
      }
      sliced = paired.slice(sessionStartIdx);
      if (sliced.length > 96) {
        const sampled: typeof sliced = [];
        const step = (sliced.length - 1) / 95;
        for (let i = 0; i < 95; i += 1) {
          sampled.push(sliced[Math.round(i * step)]);
        }
        sampled.push(sliced[sliced.length - 1]);
        sliced = sampled;
      }
    } else if (range === '1W') {
      sliced = paired.slice(-7);
    }

    return sliced.map((bar) => {
      const time = bar.tSec * 1000;
      const d = new Date(time);
      const label =
        range === '1D'
          ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
          : range === 'ALL'
            ? `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`
            : `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
      return {
        time,
        label,
        close: bar.close,
      };
    });
  } catch {
    return [];
  }
}

interface TvDividendRow {
  tvSymbol: string;
  exchange: string;
  ticker: string;
  close: number;
  currency: string;
  recentExSec: number | null;
  upcomingExSec: number | null;
  recentPaySec: number | null;
  upcomingPaySec: number | null;
  recentAmt: number;
  upcomingAmt: number;
  yieldPct: number;
  dpsFy: number;
}

async function fetchTradingViewRegionalDividends(
  region: 'taiwan' | 'america',
  tvTickers: string[],
): Promise<TvDividendRow[]> {
  if (tvTickers.length === 0) return [];
  try {
    const res = await fetch(`https://scanner.tradingview.com/${region}/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        symbols: { tickers: tvTickers },
        columns: [
          'close',
          'currency',
          'dividend_ex_date_recent',
          'dividend_ex_date_upcoming',
          'dividend_payment_date_recent',
          'dividend_payment_date_upcoming',
          'dividend_amount_recent',
          'dividend_amount_upcoming',
          'dividends_yield',
          'dividends_yield_current',
          'dps_common_stock_prim_issue_fy',
        ],
      }),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{ s?: string; d?: unknown[] }>;
    };
    const out: TvDividendRow[] = [];
    for (const item of json.data || []) {
      if (!item?.s || !Array.isArray(item.d)) continue;
      const [exchange, ticker] = item.s.split(':');
      const d = item.d;
      const numOrNull = (val: unknown) => {
        const n = Number(val);
        return Number.isFinite(n) && n > 0 ? n : null;
      };
      out.push({
        tvSymbol: item.s,
        exchange: exchange || '',
        ticker: ticker || '',
        close: Number(d[0]) || 0,
        currency: typeof d[1] === 'string' ? d[1] : region === 'taiwan' ? 'TWD' : 'USD',
        recentExSec: numOrNull(d[2]),
        upcomingExSec: numOrNull(d[3]),
        recentPaySec: numOrNull(d[4]),
        upcomingPaySec: numOrNull(d[5]),
        recentAmt: Number(d[6]) > 0 ? Number(d[6]) : 0,
        upcomingAmt: Number(d[7]) > 0 ? Number(d[7]) : 0,
        yieldPct:
          Number(d[8]) > 0 ? Number(d[8]) : Number(d[9]) > 0 ? Number(d[9]) : 0,
        dpsFy: Number(d[10]) > 0 ? Number(d[10]) : 0,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function loadCloudCreds(): CloudCreds | null {
  try {
    const raw = localStorage.getItem(CREDS_KEY) || localStorage.getItem(`${CREDS_KEY}:default`);
    if (!raw) return null;
    return JSON.parse(raw) as CloudCreds;
  } catch {
    return null;
  }
}

function saveCloudCreds(creds: CloudCreds | null): void {
  if (!creds) {
    localStorage.removeItem(CREDS_KEY);
    localStorage.removeItem(`${CREDS_KEY}:default`);
  } else {
    localStorage.setItem(CREDS_KEY, JSON.stringify(creds));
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
        last_tx_date: h.last_tx_date,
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
    tx_type?: 'buy' | 'sell';
    tx_date?: string;
  }) {
    const snap = loadVault();
    const now = new Date().toISOString();
    const nowMs = Date.now();
    const txType: 'buy' | 'sell' = input.tx_type === 'sell' ? 'sell' : 'buy';
    const txDate = input.tx_date || getTodayDateStr();
    let sym = input.symbol.trim().toUpperCase();
    if (input.category_id === 'crypto' && !sym.endsWith('USDT')) sym = `${sym}USDT`;
    if (input.category_id === 'tw_stock') sym = sym.replace(/\.TWO?$/i, '');

    const cat = snap.categories.find((c) => c.id === input.category_id);
    const currency = input.quote_currency || cat?.default_currency || 'USD';

    const resolvedLogo =
      input.logo_url || resolveTradingViewLogoClient(sym, input.category_id, currency);

    const existing = snap.holdings.find(
      (h) => h.deleted_at_ms === 0 && h.category_id === input.category_id && h.symbol === sym,
    );

    if (txType === 'sell') {
      if (!existing || existing.quantity < input.quantity) {
        throw new Error('持有數量不足或尚未建倉，無法賣出');
      }
      existing.quantity = Math.max(0, existing.quantity - input.quantity);
      existing.display_name = input.display_name || existing.display_name;
      if (!existing.last_tx_date || txDate >= existing.last_tx_date) {
        existing.last_tx_date = txDate;
      }
      existing.updated_at = now;
      existing.updated_at_ms = nowMs;

      if (input.category_id !== 'cash') {
        snap.transactions.push({
          sync_id: uuid(),
          holding_sync_id: existing.sync_id,
          tx_type: 'sell',
          symbol: sym,
          category_id: input.category_id,
          quantity: input.quantity,
          unit_price: input.avg_cost,
          fee: 0,
          total_amount: input.quantity * input.avg_cost,
          currency,
          expense_category: null,
          note: input.notes || '賣出減碼',
          tx_date: txDate,
          created_at: now,
          updated_at_ms: nowMs,
          deleted_at_ms: 0,
        });
      }
      saveVault(snap);
      return;
    }

    let holdingSyncId: string;
    if (existing) {
      const newQty = existing.quantity + input.quantity;
      existing.avg_cost =
        newQty > 0
          ? (existing.quantity * existing.avg_cost + input.quantity * input.avg_cost) / newQty
          : input.avg_cost;
      existing.quantity = newQty;
      existing.display_name = input.display_name || existing.display_name;
      if (resolvedLogo && !existing.logo_url) existing.logo_url = resolvedLogo;
      if (!existing.last_tx_date || txDate >= existing.last_tx_date) {
        existing.last_tx_date = txDate;
      }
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
        logo_url: resolvedLogo,
        notes: input.notes || '',
        last_tx_date: txDate,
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
        tx_date: txDate,
        created_at: now,
        updated_at_ms: nowMs,
        deleted_at_ms: 0,
      });
    }
    saveVault(snap);
  },

  updateHolding(
    symbol: string,
    categoryId: string,
    patch: Partial<Holding> & { tx_date?: string },
  ) {
    const snap = loadVault();
    const target = snap.holdings.find(
      (h) => h.deleted_at_ms === 0 && h.category_id === categoryId && h.symbol === symbol,
    );
    if (!target) return;

    const nowMs = Date.now();
    const prevQty = target.quantity;
    const { tx_date: txDatePatch, ...holdingPatch } = patch;

    Object.assign(target, holdingPatch, {
      ...(txDatePatch ? { last_tx_date: txDatePatch } : {}),
      updated_at: new Date().toISOString(),
      updated_at_ms: nowMs,
    });

    // Sync non-trade quantity/cost/date edit directly onto the last trade tx (without adding new buy/sell)
    const symUpper = target.symbol.toUpperCase();
    const matchingTxs = snap.transactions
      .filter(
        (t) =>
          t.deleted_at_ms === 0 &&
          (t.tx_type === 'buy' || t.tx_type === 'sell') &&
          (t.holding_sync_id === target.sync_id ||
            ((t.symbol || '').toUpperCase() === symUpper && t.category_id === target.category_id)),
      )
      .sort((a, b) => {
        const cmp = (b.tx_date || '').localeCompare(a.tx_date || '');
        return cmp !== 0 ? cmp : (b.updated_at_ms || 0) - (a.updated_at_ms || 0);
      });

    if (matchingTxs.length > 0) {
      const latestTx = matchingTxs[0];
      if (txDatePatch) {
        latestTx.tx_date = txDatePatch;
      }
      if (patch.quantity !== undefined || patch.avg_cost !== undefined) {
        const nextQty = target.quantity;
        const nextCost = target.avg_cost;
        if (matchingTxs.length === 1 && latestTx.tx_type === 'buy') {
          latestTx.quantity = nextQty;
          latestTx.unit_price = nextCost;
          latestTx.total_amount = nextQty * nextCost + (latestTx.fee || 0);
        } else if (nextQty !== prevQty) {
          const deltaQty = nextQty - prevQty;
          if (latestTx.tx_type === 'buy') {
            latestTx.quantity = Math.max(0, latestTx.quantity + deltaQty);
            latestTx.total_amount =
              latestTx.quantity * latestTx.unit_price + (latestTx.fee || 0);
          } else if (latestTx.tx_type === 'sell') {
            latestTx.quantity = Math.max(0, latestTx.quantity - deltaQty);
            latestTx.total_amount = Math.max(
              0,
              latestTx.quantity * latestTx.unit_price - (latestTx.fee || 0),
            );
          }
        }
      }
      latestTx.updated_at_ms = nowMs;
    }

    saveVault(snap);
  },

  deleteHolding(symbol: string, categoryId: string): { syncId: string; label: string } | null {
    const snap = loadVault();
    const target = snap.holdings.find(
      (h) => h.deleted_at_ms === 0 && h.category_id === categoryId && h.symbol === symbol,
    );
    if (!target) return null;
    const nowMs = Date.now();
    target.deleted_at_ms = nowMs;
    target.updated_at_ms = nowMs;
    saveVault(snap);
    return { syncId: target.sync_id, label: `${target.display_name} (${target.symbol})` };
  },

  restoreHolding(syncId: string): boolean {
    const snap = loadVault();
    const target = snap.holdings.find((h) => h.sync_id === syncId);
    if (!target) return false;
    target.deleted_at_ms = 0;
    target.updated_at_ms = Date.now();
    saveVault(snap);
    return true;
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

    const resolvedTxDate = input.tx_date || getTodayDateStr();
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
          if (!h.last_tx_date || resolvedTxDate >= h.last_tx_date) {
            h.last_tx_date = resolvedTxDate;
          }
          h.updated_at_ms = nowMs;
        } else if (input.tx_type === 'sell' && qty > 0) {
          h.quantity = Math.max(0, h.quantity - qty);
          if (!h.last_tx_date || resolvedTxDate >= h.last_tx_date) {
            h.last_tx_date = resolvedTxDate;
          }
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
      tx_date: resolvedTxDate,
      created_at: now,
      updated_at_ms: nowMs,
      deleted_at_ms: 0,
    });
    saveVault(snap);
  },

  deleteTransaction(txDate: string, totalAmount: number, txType: string): { syncId: string; label: string } | null {
    const snap = loadVault();
    const target = snap.transactions.find(
      (t) => t.deleted_at_ms === 0 && t.tx_date === txDate && t.total_amount === totalAmount && t.tx_type === txType,
    );
    if (!target) return null;
    const nowMs = Date.now();
    target.deleted_at_ms = nowMs;
    target.updated_at_ms = nowMs;
    saveVault(snap);
    return {
      syncId: target.sync_id,
      label: target.note || target.symbol || target.expense_category || '交易紀錄',
    };
  },

  restoreTransaction(syncId: string): boolean {
    const snap = loadVault();
    const target = snap.transactions.find((t) => t.sync_id === syncId);
    if (!target) return false;
    target.deleted_at_ms = 0;
    target.updated_at_ms = Date.now();
    saveVault(snap);
    return true;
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

  saveQuoteCache(quotes: Record<string, LiveQuote>, fxRate?: number): void {
    const snap = loadVault();
    snap.quoteCache = { ...(snap.quoteCache || {}), ...quotes };
    if (typeof fxRate === 'number' && Number.isFinite(fxRate) && fxRate > 15) {
      snap.fxRate = fxRate;
    }
    saveVault(snap);
  },

  async searchMarketCloud(q: string, categoryId?: string): Promise<SearchResult[]> {
    const clean = q.trim().toUpperCase();
    if (!clean) return [];
    const results: SearchResult[] = [];

    const tasks: Array<Promise<void>> = [];

    if (categoryId === 'crypto' || !categoryId) {
      tasks.push(
        (async () => {
          const sym = clean.endsWith('USDT') ? clean : `${clean}USDT`;
          try {
            const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`);
            if (res.ok) {
              const d = (await res.json()) as { lastPrice: string; priceChangePercent: string };
              const base = sym.replace(/USDT$/, '');
              results.push({
                symbol: sym,
                name: `${base} (Binance)`,
                categoryId: 'crypto',
                market: 'BINANCE',
                currency: 'USDT',
                price: Number(d.lastPrice),
                changePercent: Number(d.priceChangePercent),
                logo_url: resolveTradingViewLogoClient(sym, 'crypto', 'USDT'),
              });
            }
          } catch {
            // ignore
          }
        })(),
      );
    }

    if (categoryId === 'tw_stock' || (!categoryId && /^[0-9A-Z]{4,6}$/.test(clean.replace(/\.TWO?$/i, '')))) {
      tasks.push(
        (async () => {
          const code = clean.replace(/\.TWO?$/i, '');
          const [tvRows, cnyesMap] = await Promise.all([
            fetchTradingViewScannerBatch(TW_EXCHANGES.map((ex) => `${ex}:${code}`)),
            fetchCnyesBatchQuotes([{ symbol: code, category_id: 'tw_stock' }]),
          ]);

          const preferredRow =
            TW_EXCHANGES.map((ex) => tvRows.find((r) => r.tvSymbol === `${ex}:${code}`)).find(Boolean) || tvRows[0];
          const cnyesEntry = cnyesMap[makeQuoteKey('tw_stock', code)];

          if (cnyesEntry || preferredRow) {
            results.push({
              symbol: code,
              name: cnyesEntry?.cname || preferredRow?.description || code,
              categoryId: 'tw_stock',
              market: preferredRow?.exchange || 'TWSE',
              currency: 'TWD',
              price: cnyesEntry?.quote.price ?? preferredRow!.close,
              changePercent: cnyesEntry?.quote.changePercent ?? preferredRow!.changePercent,
              logo_url: preferredRow?.logoid
                ? `https://s3-symbol-logo.tradingview.com/${preferredRow.logoid}--big.svg`
                : resolveTradingViewLogoClient(code, 'tw_stock', 'TWD'),
            });
          }
        })(),
      );
    }

    if (categoryId === 'us_stock' || (!categoryId && /^[A-Z.-]{1,10}$/.test(clean))) {
      tasks.push(
        (async () => {
          const [tvRows, cnyesMap] = await Promise.all([
            fetchTradingViewScannerBatch(US_EXCHANGES.map((ex) => `${ex}:${clean}`)),
            fetchCnyesBatchQuotes([{ symbol: clean, category_id: 'us_stock' }]),
          ]);
          const preferredRow =
            US_EXCHANGES.map((ex) => tvRows.find((r) => r.tvSymbol === `${ex}:${clean}`)).find(Boolean) || tvRows[0];
          const cnyesEntry = cnyesMap[makeQuoteKey('us_stock', clean)];

          if (preferredRow || cnyesEntry) {
            results.push({
              symbol: clean,
              name: preferredRow?.description || cnyesEntry?.cname || clean,
              categoryId: 'us_stock',
              market: preferredRow?.exchange || 'US',
              currency: 'USD',
              price: cnyesEntry?.quote.price ?? preferredRow!.close,
              changePercent: cnyesEntry?.quote.changePercent ?? preferredRow!.changePercent,
              logo_url: preferredRow?.logoid
                ? `https://s3-symbol-logo.tradingview.com/${preferredRow.logoid}--big.svg`
                : resolveTradingViewLogoClient(clean, 'us_stock', 'USD'),
            });
          }
        })(),
      );
    }

    await Promise.all(tasks);
    return results;
  },

  async fetchBatchStockQuotesCloud(
    holdings: Array<{ symbol: string; category_id: string; display_name: string }>,
  ): Promise<{ quotes: Record<string, LiveQuote>; sparklines: Record<string, number[]> }> {
    const quotes: Record<string, LiveQuote> = {};
    const sparklines: Record<string, number[]> = {};
    const dedup = new Map<
      string,
      { symbol: string; code: string; category_id: 'tw_stock' | 'us_stock'; display_name: string }
    >();

    for (const h of holdings) {
      if (h.category_id !== 'tw_stock' && h.category_id !== 'us_stock') continue;
      const clean = h.symbol.trim().toUpperCase();
      const code = h.category_id === 'tw_stock' ? clean.replace(/\.TWO?$/i, '') : clean;
      const key = makeQuoteKey(h.category_id, code);
      if (!dedup.has(key)) {
        dedup.set(key, {
          symbol: code,
          code,
          category_id: h.category_id,
          display_name: h.display_name,
        });
      }
    }

    if (dedup.size === 0) return { quotes, sparklines };

    const items = Array.from(dedup.values());
    const cnyesQuotes = await fetchCnyesBatchQuotes(
      items.map((it) => ({
        symbol: it.code,
        category_id: it.category_id,
        display_name: it.display_name,
      })),
    );

    const missing: typeof items = [];
    for (const [key, item] of dedup.entries()) {
      const hit = cnyesQuotes[key];
      if (hit) {
        quotes[key] = hit.quote;
      } else {
        missing.push(item);
      }
    }

    if (missing.length > 0) {
      const tvTickers: string[] = [];
      for (const item of missing) {
        const exchanges = item.category_id === 'tw_stock' ? TW_EXCHANGES : US_EXCHANGES;
        for (const ex of exchanges) {
          tvTickers.push(`${ex}:${item.code}`);
        }
      }
      const tvRows = await fetchTradingViewScannerBatch(tvTickers);
      for (const item of missing) {
        const exchanges = item.category_id === 'tw_stock' ? TW_EXCHANGES : US_EXCHANGES;
        const matched = exchanges
          .map((ex) => tvRows.find((r) => r.tvSymbol === `${ex}:${item.code}`))
          .find(Boolean);
        if (matched) {
          const key = makeQuoteKey(item.category_id, item.code);
          quotes[key] = tvRowToLiveQuote(
            matched,
            item.category_id,
            item.code,
            item.display_name,
            true,
          );
        }
      }
    }

    return { quotes, sparklines };
  },

  async fetchBatchCryptoQuotesCloud(
    holdings: Array<{ symbol: string; category_id: string; display_name: string }>,
  ): Promise<Record<string, LiveQuote>> {
    const quotes: Record<string, LiveQuote> = {};
    const dedup = new Map<string, { symbol: string; display_name: string }>();

    for (const h of holdings) {
      if (h.category_id !== 'crypto') continue;
      const sym = h.symbol.trim().toUpperCase();
      if (!sym || dedup.has(sym)) continue;
      dedup.set(sym, { symbol: sym, display_name: h.display_name });
    }

    if (dedup.size === 0) return quotes;

    const toBinanceQuote = (
      row: {
        symbol?: string;
        lastPrice?: string;
        openPrice?: string;
        prevClosePrice?: string;
        priceChange?: string;
        priceChangePercent?: string;
        highPrice?: string;
        lowPrice?: string;
        volume?: string;
      },
      meta: { symbol: string; display_name: string },
    ): LiveQuote | null => {
      const price = Number(row.lastPrice);
      if (!Number.isFinite(price) || price <= 0) return null;
      const open = Number(row.openPrice);
      const prevRaw = Number(row.prevClosePrice);
      const prevClose =
        Number.isFinite(open) && open > 0
          ? open
          : Number.isFinite(prevRaw) && prevRaw > 0
            ? prevRaw
            : price;
      const change = Number.isFinite(Number(row.priceChange))
        ? Number(row.priceChange)
        : price - prevClose;
      const changePercent = Number.isFinite(Number(row.priceChangePercent))
        ? Number(row.priceChangePercent)
        : prevClose > 0
          ? (change / prevClose) * 100
          : 0;
      const key = makeQuoteKey('crypto', meta.symbol);
      return {
        key,
        symbol: meta.symbol,
        categoryId: 'crypto',
        name: meta.display_name || meta.symbol,
        price,
        prevClose,
        change,
        changePercent,
        dayHigh: Number(row.highPrice) > 0 ? Number(row.highPrice) : undefined,
        dayLow: Number(row.lowPrice) > 0 ? Number(row.lowPrice) : undefined,
        volume: Number(row.volume) > 0 ? Number(row.volume) : undefined,
        currency: 'USDT',
        provider: 'binance',
        updatedAt: Date.now(),
        isLiveStream: true,
      };
    };

    const symbols = Array.from(dedup.keys());
    try {
      const url = `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`;
      const res = await fetchWithTimeout(url, {}, 4500);
      if (res.ok) {
        const list = (await res.json()) as Array<{
          symbol?: string;
          lastPrice?: string;
          openPrice?: string;
          prevClosePrice?: string;
          priceChange?: string;
          priceChangePercent?: string;
          highPrice?: string;
          lowPrice?: string;
          volume?: string;
        }>;
        for (const row of list) {
          const sym = (row.symbol || '').toUpperCase();
          const meta = dedup.get(sym);
          if (!meta) continue;
          const q = toBinanceQuote(row, meta);
          if (q) quotes[q.key] = q;
        }
        if (Object.keys(quotes).length > 0) return quotes;
      }
    } catch {
      // fall through to per-symbol fallback
    }

    // Per-symbol fallback in case one invalid symbol rejected the batch request
    await Promise.all(
      symbols.map(async (sym) => {
        const meta = dedup.get(sym);
        if (!meta) return;
        try {
          const res = await fetchWithTimeout(
            `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`,
            {},
            4500,
          );
          if (!res.ok) return;
          const row = (await res.json()) as {
            symbol?: string;
            lastPrice?: string;
            openPrice?: string;
            prevClosePrice?: string;
            priceChange?: string;
            priceChangePercent?: string;
            highPrice?: string;
            lowPrice?: string;
            volume?: string;
          };
          const q = toBinanceQuote(row, meta);
          if (q) quotes[q.key] = q;
        } catch {
          // ignore
        }
      }),
    );

    return quotes;
  },

  async fetchBatchSparklinesCloud(
    holdings: Array<{ symbol: string; category_id: string }>,
  ): Promise<Record<string, number[]>> {
    const out: Record<string, number[]> = {};
    const seen = new Set<string>();
    const tasks: Array<Promise<void>> = [];

    for (const h of holdings) {
      if (h.category_id === 'cash') continue;
      const clean = h.symbol.trim().toUpperCase();
      const code = h.category_id === 'tw_stock' ? clean.replace(/\.TWO?$/i, '') : clean;
      const key = makeQuoteKey(h.category_id, code);
      if (seen.has(key)) continue;
      seen.add(key);

      if (h.category_id === 'crypto') {
        tasks.push(
          (async () => {
            try {
              const res = await fetch(
                `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(code)}&interval=4h&limit=42`,
              );
              if (!res.ok) return;
              const klines = (await res.json()) as Array<[number, string, string, string, string]>;
              const pts = klines.map((k) => Number(k[4])).filter((v) => Number.isFinite(v) && v > 0);
              if (pts.length >= 2) out[key] = pts;
            } catch {
              // ignore
            }
          })(),
        );
      } else if (h.category_id === 'tw_stock' || h.category_id === 'us_stock') {
        const cat = h.category_id;
        tasks.push(
          (async () => {
            const pts = await fetchCnyesHistory(code, cat, '1M');
            const closes = pts.slice(-8).map((p) => p.close);
            if (closes.length >= 2) out[key] = closes;
          })(),
        );
      }
    }

    await Promise.all(tasks);
    return out;
  },

  async fetchHoldingsDividendsCloud(
    holdings: EnrichedHolding[],
  ): Promise<HoldingDividendEstimate[]> {
    const twTickers: string[] = [];
    const usTickers: string[] = [];
    const twSeen = new Set<string>();
    const usSeen = new Set<string>();

    for (const h of holdings) {
      const clean = h.symbol.trim().toUpperCase();
      if (h.category_id === 'tw_stock') {
        const code = clean.replace(/\.TWO?$/i, '');
        if (!twSeen.has(code)) {
          twSeen.add(code);
          for (const ex of TW_EXCHANGES) twTickers.push(`${ex}:${code}`);
        }
      } else if (h.category_id === 'us_stock') {
        if (!usSeen.has(clean)) {
          usSeen.add(clean);
          for (const ex of US_EXCHANGES) usTickers.push(`${ex}:${clean}`);
        }
      }
    }

    const [twRows, usRows] = await Promise.all([
      fetchTradingViewRegionalDividends('taiwan', twTickers),
      fetchTradingViewRegionalDividends('america', usTickers),
    ]);

    const now = new Date();
    const startOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const nowMs = Date.now();

    return holdings.map((h) => {
      const baseNone: HoldingDividendEstimate = {
        quoteKey: h.quoteKey,
        symbol: h.symbol,
        displayName: h.display_name,
        categoryId: h.category_id,
        currency: h.quote_currency,
        quantity: h.quantity,
        avgCost: h.avg_cost,
        livePrice: h.livePrice,
        hasDividend: false,
        status: 'none',
        frequencyLabel: '不定期',
        payoutsPerYear: 0,
        exDateMs: null,
        paymentDateMs: null,
        lastExDateMs: null,
        dividendPerShare: 0,
        annualDividendPerShare: 0,
        dividendYieldPercent: 0,
        estimatedNextPayoutNative: 0,
        estimatedAnnualPayoutNative: 0,
        yieldOnCostPercent: 0,
        updatedAt: nowMs,
      };

      if (h.category_id !== 'tw_stock' && h.category_id !== 'us_stock') {
        return baseNone;
      }

      const clean = h.symbol.trim().toUpperCase();
      const code = h.category_id === 'tw_stock' ? clean.replace(/\.TWO?$/i, '') : clean;
      const exchanges = h.category_id === 'tw_stock' ? TW_EXCHANGES : US_EXCHANGES;
      const pool = h.category_id === 'tw_stock' ? twRows : usRows;
      const row = exchanges
        .map((ex) => pool.find((r) => r.tvSymbol === `${ex}:${code}`))
        .find(Boolean);

      if (!row) return baseNone;

      const hasDivSignal = Boolean(
        row.upcomingExSec ||
          row.recentExSec ||
          row.upcomingAmt > 0 ||
          row.recentAmt > 0 ||
          row.yieldPct > 0 ||
          row.dpsFy > 0,
      );
      if (!hasDivSignal) return baseNone;

      const close = h.livePrice > 0 ? h.livePrice : row.close;
      const sampleAmt = row.upcomingAmt > 0 ? row.upcomingAmt : row.recentAmt;
      const annualDps =
        row.dpsFy > 0
          ? row.dpsFy
          : row.yieldPct > 0 && close > 0
            ? close * (row.yieldPct / 100)
            : 0;

      let payoutsPerYear = 1;
      let frequencyLabel: HoldingDividendEstimate['frequencyLabel'] = '年配息';
      if (annualDps > 0 && sampleAmt > 0) {
        const ratio = annualDps / sampleAmt;
        if (ratio >= 8) {
          payoutsPerYear = 12;
          frequencyLabel = '月配息';
        } else if (ratio >= 2.75) {
          payoutsPerYear = 4;
          frequencyLabel = '季配息';
        } else if (ratio >= 1.5) {
          payoutsPerYear = 2;
          frequencyLabel = '半年配';
        } else {
          payoutsPerYear = 1;
          frequencyLabel = '年配息';
        }
      } else if (row.upcomingAmt > 0 || row.recentAmt > 0) {
        payoutsPerYear = 4;
        frequencyLabel = '季配息';
      }

      let status: HoldingDividendEstimate['status'] = 'estimated';
      let exDateMs: number | null = null;
      let paymentDateMs: number | null = null;
      const lastExDateMs = row.recentExSec ? row.recentExSec * 1000 : null;
      let dividendPerShare = sampleAmt;

      if (row.upcomingExSec && row.upcomingExSec * 1000 >= startOfTodayMs) {
        status = 'confirmed';
        exDateMs = row.upcomingExSec * 1000;
        paymentDateMs = row.upcomingPaySec ? row.upcomingPaySec * 1000 : null;
        if (dividendPerShare <= 0 && annualDps > 0) {
          dividendPerShare = annualDps / payoutsPerYear;
        }
      } else if (row.recentExSec) {
        status = 'estimated';
        const stepMonths = Math.max(1, Math.round(12 / payoutsPerYear));
        const proj = new Date(row.recentExSec * 1000);
        let guard = 0;
        while (proj.getTime() < startOfTodayMs && guard < 24) {
          proj.setMonth(proj.getMonth() + stepMonths);
          guard += 1;
        }
        exDateMs = proj.getTime();
        if (row.recentPaySec && row.recentPaySec > row.recentExSec) {
          paymentDateMs = exDateMs + (row.recentPaySec - row.recentExSec) * 1000;
        }
        if (dividendPerShare <= 0 && annualDps > 0) {
          dividendPerShare = annualDps / payoutsPerYear;
        }
      } else if (annualDps > 0) {
        status = 'estimated';
        dividendPerShare = annualDps / payoutsPerYear;
      } else {
        return baseNone;
      }

      const finalAnnualDps = annualDps > 0 ? annualDps : dividendPerShare * payoutsPerYear;
      const dividendYieldPercent =
        row.yieldPct > 0 ? row.yieldPct : close > 0 ? (finalAnnualDps / close) * 100 : 0;

      return {
        quoteKey: h.quoteKey,
        symbol: code,
        displayName: h.display_name,
        categoryId: h.category_id,
        currency: h.quote_currency,
        quantity: h.quantity,
        avgCost: h.avg_cost,
        livePrice: close,
        hasDividend: dividendPerShare > 0 || finalAnnualDps > 0,
        status,
        frequencyLabel,
        payoutsPerYear,
        exDateMs,
        paymentDateMs,
        lastExDateMs,
        dividendPerShare,
        annualDividendPerShare: finalAnnualDps,
        dividendYieldPercent,
        estimatedNextPayoutNative: h.quantity * dividendPerShare,
        estimatedAnnualPayoutNative: h.quantity * finalAnnualDps,
        yieldOnCostPercent: h.avg_cost > 0 ? (finalAnnualDps / h.avg_cost) * 100 : 0,
        updatedAt: nowMs,
      };
    });
  },

  async fetchStockQuoteCloud(
    symbol: string,
    categoryId: string,
    displayName?: string,
  ): Promise<{ quote: LiveQuote; sparkline: number[] } | null> {
    const start14d = new Date(Date.now() - 16 * 86400_000).toISOString().slice(0, 10);
    const clean = symbol.trim().toUpperCase();
    try {
      if (categoryId === 'tw_stock') {
        const code = clean.replace(/\.TWO?$/i, '');
        const res = await fetch(
          `https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=${encodeURIComponent(code)}&start_date=${start14d}`,
        );
        if (!res.ok) return null;
        const json = (await res.json()) as { data?: Array<{ date: string; close: number; spread?: number }> };
        const rows = (json.data || []).filter((r) => typeof r.close === 'number').sort((a, b) => a.date.localeCompare(b.date));
        if (rows.length === 0) return null;
        const latest = rows[rows.length - 1];
        const prev = rows.length >= 2 ? rows[rows.length - 2].close : latest.close - (latest.spread || 0);
        const key = makeQuoteKey('tw_stock', code);
        return {
          quote: {
            key,
            symbol: code,
            categoryId: 'tw_stock',
            name: displayName || code,
            price: latest.close,
            prevClose: prev,
            change: latest.close - prev,
            changePercent: prev > 0 ? ((latest.close - prev) / prev) * 100 : 0,
            currency: 'TWD',
            provider: 'twse',
            updatedAt: Date.now(),
            isLiveStream: false,
          },
          sparkline: rows.slice(-7).map((r) => r.close),
        };
      }

      if (categoryId === 'us_stock') {
        const res = await fetch(
          `https://api.finmindtrade.com/api/v4/data?dataset=USStockPrice&data_id=${encodeURIComponent(clean)}&start_date=${start14d}`,
        );
        if (!res.ok) return null;
        const json = (await res.json()) as { data?: Array<{ date: string; Close: number }> };
        const rows = (json.data || []).filter((r) => typeof r.Close === 'number').sort((a, b) => a.date.localeCompare(b.date));
        if (rows.length === 0) return null;
        const latest = rows[rows.length - 1];
        const prev = rows.length >= 2 ? rows[rows.length - 2].Close : latest.Close;
        const key = makeQuoteKey('us_stock', clean);
        return {
          quote: {
            key,
            symbol: clean,
            categoryId: 'us_stock',
            name: displayName || clean,
            price: latest.Close,
            prevClose: prev,
            change: latest.Close - prev,
            changePercent: prev > 0 ? ((latest.Close - prev) / prev) * 100 : 0,
            currency: 'USD',
            provider: 'yahoo',
            updatedAt: Date.now(),
            isLiveStream: false,
          },
          sparkline: rows.slice(-7).map((r) => r.Close),
        };
      }
    } catch {
      return null;
    }
    return null;
  },

  async fetchAssetHistoryCloud(
    symbol: string,
    categoryId: string,
    range: HistoryRange,
  ): Promise<HistoricalPoint[]> {
    if (categoryId === 'crypto') {
      return this.fetchCryptoHistoryCloud(symbol, range);
    }
    if (categoryId === 'tw_stock' || categoryId === 'us_stock') {
      return fetchCnyesHistory(symbol, categoryId, range);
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
      const tvRows = await fetchTradingViewScannerBatch(['FX_IDC:USDTWD']);
      const liveFx = tvRows[0]?.close;
      if (typeof liveFx === 'number' && Number.isFinite(liveFx) && liveFx > 15 && liveFx < 60) {
        return liveFx;
      }
    } catch {
      // fall back to Open Exchange Rates API
    }

    try {
      const res = await fetchWithTimeout('https://open.er-api.com/v6/latest/USD', {}, 4500);
      if (!res.ok) return null;
      const d = (await res.json()) as { rates?: { TWD?: number } };
      return d.rates?.TWD && d.rates.TWD > 15 && d.rates.TWD < 60 ? d.rates.TWD : null;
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

  resetDemoData() {
    this.clearAll();
    const demos = [
      { symbol: '2330', display_name: '台積電', category_id: 'tw_stock', market: 'TWSE', quote_currency: 'TWD' as CurrencyCode, quantity: 500, avg_cost: 980 },
      { symbol: 'NVDA', display_name: 'NVIDIA Corp.', category_id: 'us_stock', market: 'NASDAQ', quote_currency: 'USD' as CurrencyCode, quantity: 28, avg_cost: 124.5 },
      { symbol: 'BTCUSDT', display_name: 'Bitcoin (BTC)', category_id: 'crypto', market: 'BINANCE', quote_currency: 'USDT' as CurrencyCode, quantity: 0.18, avg_cost: 44500 },
      { symbol: 'TWD-CASH', display_name: '台幣備用金帳戶', category_id: 'cash', market: 'BANK', quote_currency: 'TWD' as CurrencyCode, quantity: 280000, avg_cost: 1, manual_price: 1 },
    ];
    for (const d of demos) {
      this.addHolding(d);
    }
  },

  exportBackupJson(): string {
    const state = this.getReadState();
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        categories: state.categories,
        holdings: state.holdings,
        transactions: state.transactions,
        settings: state.settings,
      },
      null,
      2,
    );
  },

  buildGithubPairingUrl(): string | null {
    const creds = loadCloudCreds();
    if (!creds?.token || !creds?.gistId) return null;
    const payload = {
      v: 1,
      g: {
        t: creds.token,
        id: creds.gistId,
        gu: creds.username,
        gn: creds.name,
        ga: creds.avatarUrl,
      },
    };
    const encoded = encodeBase64UrlUtf8(JSON.stringify(payload));
    return `${CLOUD_APP_URL}?gh=${encodeURIComponent(creds.username)}#pair=${encoded}`;
  },

  getQuoteKey: makeQuoteKey,
};
