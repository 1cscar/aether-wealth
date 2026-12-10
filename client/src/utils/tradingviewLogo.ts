const TV_CDN_BASE = 'https://s3-symbol-logo.tradingview.com';
const TV_SCAN_URL = 'https://scanner.tradingview.com/global/scan';
const LOGO_CACHE_STORAGE_KEY = 'aetherwealth_tv_logo_cache_v1';
const CACHE_TTL_MS = 14 * 86400_000;

const LEGACY_BROKEN_SUFFIXES = ['/tsmc--big.svg', '/yuanta--big.svg'];

const US_LOGO_SLUGS: Record<string, string> = {
  NVDA: 'nvidia',
  AAPL: 'apple',
  MSFT: 'microsoft',
  GOOGL: 'alphabet',
  GOOG: 'alphabet',
  AMZN: 'amazon',
  META: 'meta-platforms',
  TSLA: 'tesla',
  AMD: 'advanced-micro-devices',
  TSM: 'taiwan-semiconductor',
  SPCX: 'spacex',
  VOO: 'vanguard',
  VTI: 'vanguard',
  VT: 'vanguard',
  QQQ: 'invesco',
  SPY: 'spdr',
  IVV: 'ishares',
  SOXX: 'ishares',
  SMH: 'vaneck',
  NFLX: 'netflix',
  AVGO: 'broadcom',
  INTC: 'intel',
  COIN: 'coinbase',
  MSTR: 'microstrategy',
  ORCL: 'oracle',
  CRM: 'salesforce',
  ADBE: 'adobe',
  COST: 'costco',
  JPM: 'jpmorgan-chase',
  V: 'visa',
  MA: 'mastercard',
  DIS: 'walt-disney',
  UBER: 'uber',
  PLTR: 'palantir',
  ARM: 'arm-holdings',
  QCOM: 'qualcomm',
  MU: 'micron-technology',
  ASML: 'asml',
  LLY: 'eli-lilly',
  UNH: 'unitedhealth-group',
  'BRK.B': 'berkshire-hathaway',
  'BRK-B': 'berkshire-hathaway',
};

const TW_LOGO_SLUGS: Record<string, string> = {
  '2330': 'taiwan-semiconductor',
  '2317': 'hon-hai',
  '2454': 'mediatek',
  '2308': 'delta-electronics',
  '2881': 'fubon-financial',
  '2882': 'cathay',
  '0050': 'yuanta-financial-holding',
  '0056': 'yuanta-financial-holding',
  '00878': 'cathay',
  '00919': 'cap-dj-us-real-estate',
  '00929': 'fuh-hwa',
  '2303': 'united-microelectronics',
  '3711': 'ase-technology',
  '2412': 'chunghwa-telecom',
  '2891': 'ctbc-financial',
  '2886': 'mega-financial',
  '2884': 'e-sun-financial',
  '1216': 'uni-president',
  '2002': 'china-steel',
  '1301': 'formosa-plastics',
  '1303': 'nan-ya-plastics',
  '3008': 'largan-precision',
  '2382': 'quanta-computer',
  '3231': 'wistron',
  '2357': 'asus',
  '6488': 'globalw-regs-gds',
  '6669': 'wiwynn',
  '2379': 'realtek',
  '3034': 'novatek',
  '2395': 'advantech',
  '2603': 'evergreen-marine',
};

interface CachedLogoEntry {
  url: string;
  ts: number;
}

let memoryCache: Record<string, CachedLogoEntry> | null = null;

function readLogoCache(): Record<string, CachedLogoEntry> {
  if (memoryCache) return memoryCache;
  memoryCache = {};
  if (typeof window === 'undefined') return memoryCache;
  try {
    const raw = localStorage.getItem(LOGO_CACHE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, CachedLogoEntry>;
      if (parsed && typeof parsed === 'object') {
        memoryCache = parsed;
      }
    }
  } catch {
    memoryCache = {};
  }
  return memoryCache;
}

function writeLogoCache(key: string, url: string): void {
  const cache = readLogoCache();
  cache[key] = { url, ts: Date.now() };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOGO_CACHE_STORAGE_KEY, JSON.stringify(cache));
    } catch {
      // ignore quota failure
    }
  }
}

export function inferAssetCategory(symbol: string, explicitCategory?: string): string {
  if (explicitCategory) return explicitCategory;
  const clean = symbol.trim().toUpperCase();
  if (clean.includes('CASH')) return 'cash';
  if (/(USDT|USDC|BUSD)$/.test(clean)) return 'crypto';
  if (/^\d{4,6}[A-Z]?$/.test(clean.replace(/\.TWO?$/i, ''))) return 'tw_stock';
  return 'us_stock';
}

export function isBrokenLegacyLogo(url?: string): boolean {
  if (!url) return false;
  return LEGACY_BROKEN_SUFFIXES.some((s) => url.endsWith(s));
}

export function getCachedTradingViewLogo(symbol: string, categoryId?: string): string {
  const cat = inferAssetCategory(symbol, categoryId);
  const clean = symbol.trim().toUpperCase();
  const key = `${cat}:${clean}`;
  const entry = readLogoCache()[key];
  if (entry && Date.now() - entry.ts < CACHE_TTL_MS && !isBrokenLegacyLogo(entry.url)) {
    return entry.url;
  }
  return '';
}

export function resolveTradingViewLogoClient(
  symbol: string,
  categoryId: string,
  currency?: string,
): string {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return '';

  const cat = inferAssetCategory(clean, categoryId);

  if (cat === 'cash') {
    const isUsd = currency === 'USD' || currency === 'USDT' || clean.includes('USD');
    return `${TV_CDN_BASE}/country/${isUsd ? 'US' : 'TW'}--big.svg`;
  }

  const cached = getCachedTradingViewLogo(clean, cat);
  if (cached) return cached;

  if (cat === 'crypto') {
    const base = clean.replace(/(USDT|USDC|BUSD|USD)$/, '');
    if (!base) return '';
    return `${TV_CDN_BASE}/crypto/XTVC${base}--big.svg`;
  }

  if (cat === 'tw_stock') {
    const code = clean.replace(/\.TWO?$/i, '');
    const slug = TW_LOGO_SLUGS[code];
    return slug ? `${TV_CDN_BASE}/${slug}--big.svg` : '';
  }

  const slug = US_LOGO_SLUGS[clean];
  return slug ? `${TV_CDN_BASE}/${slug}--big.svg` : '';
}

// Micro-batched live TradingView Global Scanner resolver (works for ANY TW/US/Crypto ticker via CORS!)
interface PendingLogoReq {
  key: string;
  tickers: string[];
  resolvers: Array<(url: string) => void>;
}

const pendingBatch = new Map<string, PendingLogoReq>();
const inflightKeys = new Map<string, Promise<string>>();
let batchTimer: number | null = null;

async function flushLogoBatch(): Promise<void> {
  batchTimer = null;
  const entries = Array.from(pendingBatch.values());
  pendingBatch.clear();
  if (entries.length === 0) return;

  const allTickers = Array.from(new Set(entries.flatMap((e) => e.tickers)));
  const resolvedByTicker = new Map<string, string>();

  try {
    const res = await fetch(TV_SCAN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        symbols: { tickers: allTickers },
        columns: ['logoid', 'base_currency_logoid'],
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        data?: Array<{ s: string; d: [string | null, string | null] }>;
      };
      for (const row of json.data || []) {
        const logoid = row.d?.[0] || row.d?.[1] || '';
        if (logoid) {
          resolvedByTicker.set(row.s.toUpperCase(), `${TV_CDN_BASE}/${logoid}--big.svg`);
        }
      }
    }
  } catch {
    // ignore network failure; AssetAvatar falls back to secondary CDNs
  }

  for (const entry of entries) {
    let found = '';
    for (const t of entry.tickers) {
      const hit = resolvedByTicker.get(t.toUpperCase());
      if (hit) {
        found = hit;
        break;
      }
    }
    if (found) {
      writeLogoCache(entry.key, found);
    }
    for (const resolve of entry.resolvers) {
      resolve(found);
    }
    inflightKeys.delete(entry.key);
  }
}

export function resolveTradingViewLogoLive(
  symbol: string,
  categoryId?: string,
  currency?: string,
): Promise<string> {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return Promise.resolve('');

  const cat = inferAssetCategory(clean, categoryId);
  if (cat === 'cash') {
    return Promise.resolve(resolveTradingViewLogoClient(clean, cat, currency));
  }

  const cached = getCachedTradingViewLogo(clean, cat);
  if (cached) return Promise.resolve(cached);

  const key = `${cat}:${clean}`;
  const existingInflight = inflightKeys.get(key);
  if (existingInflight) return existingInflight;

  let tickers: string[];
  if (cat === 'tw_stock') {
    const code = clean.replace(/\.TWO?$/i, '');
    tickers = [`TWSE:${code}`, `TPEX:${code}`];
  } else if (cat === 'crypto') {
    const sym = clean.endsWith('USDT') ? clean : `${clean}USDT`;
    tickers = [`BINANCE:${sym}`];
  } else {
    tickers = [`NASDAQ:${clean}`, `NYSE:${clean}`, `AMEX:${clean}`, `ARCA:${clean}`, `CBOE:${clean}`];
  }

  const promise = new Promise<string>((resolve) => {
    const existing = pendingBatch.get(key);
    if (existing) {
      existing.resolvers.push(resolve);
    } else {
      pendingBatch.set(key, { key, tickers, resolvers: [resolve] });
    }
    if (batchTimer === null) {
      batchTimer = window.setTimeout(() => {
        flushLogoBatch();
      }, 35);
    }
  });

  inflightKeys.set(key, promise);
  return promise;
}

export function buildLogoCandidates(
  symbol: string,
  categoryId?: string,
  savedLogoUrl?: string,
  currency?: string,
  liveResolvedUrl?: string,
): string[] {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return [];
  const cat = inferAssetCategory(clean, categoryId);

  const urls: string[] = [];
  const push = (u?: string) => {
    if (!u || isBrokenLegacyLogo(u) || urls.includes(u)) return;
    urls.push(u);
  };

  push(liveResolvedUrl);
  push(getCachedTradingViewLogo(clean, cat));
  push(resolveTradingViewLogoClient(clean, cat, currency));
  push(savedLogoUrl);

  if (cat === 'cash') {
    const isUsd = currency === 'USD' || currency === 'USDT' || clean.includes('USD');
    push(`${TV_CDN_BASE}/country/${isUsd ? 'US' : 'TW'}--big.svg`);
    return urls;
  }

  if (cat === 'crypto') {
    const base = clean.replace(/(USDT|USDC|BUSD|USD)$/, '');
    if (base) {
      push(`${TV_CDN_BASE}/crypto/XTVC${base}--big.svg`);
      push(`https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/svg/color/${base.toLowerCase()}.svg`);
      push(`https://assets.coincap.io/assets/icons/${base.toLowerCase()}@2x.png`);
    }
    return urls;
  }

  if (cat === 'tw_stock') {
    const code = clean.replace(/\.TWO?$/i, '');
    push(`https://api.elbstream.com/logos/symbol/${encodeURIComponent(code)}.TW`);
    push(`https://api.elbstream.com/logos/symbol/${encodeURIComponent(code)}.TWO`);
    push(`https://images.financialmodelingprep.com/symbol/${encodeURIComponent(code)}.TW.png`);
    return urls;
  }

  // US stocks, ETFs & custom categories
  push(`https://api.elbstream.com/logos/symbol/${encodeURIComponent(clean)}`);
  push(`https://images.financialmodelingprep.com/symbol/${encodeURIComponent(clean)}.png`);
  push(`https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/${encodeURIComponent(clean)}.png`);
  return urls;
}
