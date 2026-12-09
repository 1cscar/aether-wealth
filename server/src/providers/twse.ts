import { HistoricalPoint, HistoryRange, LiveQuote, ProviderHealth, SearchResult, SubscriptionTarget } from './types.js';
import { YahooProvider } from './yahoo.js';

interface TwseMsgItem {
  c?: string; // symbol code e.g. 2330
  n?: string; // name e.g. 台積電
  z?: string; // latest trade price (can be '-')
  pz?: string; // provisional / reference price
  y?: string; // previous close
  h?: string; // day high
  l?: string; // day low
  v?: string; // accumulated volume
  b?: string; // best bid prices separated by '_'
  a?: string; // best ask prices separated by '_'
  ex?: string; // 'tse' | 'otc'
}

const TW_POPULAR: Array<{ symbol: string; name: string; market: 'tse' | 'otc' }> = [
  { symbol: '2330', name: '台積電', market: 'tse' },
  { symbol: '0050', name: '元大台灣50', market: 'tse' },
  { symbol: '0056', name: '元大高股息', market: 'tse' },
  { symbol: '00878', name: '國泰永續高股息', market: 'tse' },
  { symbol: '2317', name: '鴻海', market: 'tse' },
  { symbol: '2454', name: '聯發科', market: 'tse' },
  { symbol: '2881', name: '富邦金', market: 'tse' },
  { symbol: '2882', name: '國泰金', market: 'tse' },
  { symbol: '6488', name: '環球晶', market: 'otc' },
];

function parsePositiveNum(raw?: string): number | null {
  if (!raw || raw === '-' || raw === '') return null;
  const first = raw.split('_')[0];
  const n = Number(first);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export class TwseProvider {
  private targets: SubscriptionTarget[] = [];
  private marketCache = new Map<string, 'tse' | 'otc'>();
  private pollTimer: NodeJS.Timeout | null = null;
  private tickTimestamps: number[] = [];
  private health: ProviderHealth = {
    provider: 'twse',
    label: 'TWSE / TPEx MIS 即時報價',
    status: 'offline',
    mode: 'TWSE MIS 2.5s Polling + Yahoo Fallback',
    lastUpdateAt: null,
    lastError: null,
    subscribedCount: 0,
    ticksPerMinute: 0,
  };

  constructor(
    private onQuote: (quote: LiveQuote) => void,
    private yahoo: YahooProvider,
  ) {}

  public getHealth(): ProviderHealth {
    const cutoff = Date.now() - 60_000;
    this.tickTimestamps = this.tickTimestamps.filter((t) => t >= cutoff);
    return {
      ...this.health,
      subscribedCount: this.targets.length,
      ticksPerMinute: this.tickTimestamps.length,
    };
  }

  public async setSubscriptions(targets: SubscriptionTarget[]): Promise<void> {
    this.targets = targets;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    if (this.targets.length === 0) {
      this.health.status = 'offline';
      return;
    }

    for (const t of targets) {
      if (t.market === 'otc' || t.market === 'tse') {
        this.marketCache.set(t.symbol, t.market);
      }
    }

    await this.pollOnce();
    this.pollTimer = setInterval(() => {
      this.pollOnce();
    }, 2500);
  }

  private async queryMis(exChList: string[]): Promise<TwseMsgItem[]> {
    if (exChList.length === 0) return [];
    const url = `https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${encodeURIComponent(exChList.join('|'))}&json=1&delay=0`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://mis.twse.com.tw/stock/fibest.jsp',
      },
    });
    if (!res.ok) throw new Error(`TWSE MIS HTTP ${res.status}`);
    const data = (await res.json()) as { msgArray?: TwseMsgItem[] };
    return data.msgArray || [];
  }

  private async pollOnce(): Promise<void> {
    if (this.targets.length === 0) return;
    try {
      const chList: string[] = [];
      for (const t of this.targets) {
        const known = this.marketCache.get(t.symbol);
        if (known) {
          chList.push(`${known}_${t.symbol}.tw`);
        } else {
          chList.push(`tse_${t.symbol}.tw`, `otc_${t.symbol}.tw`);
        }
      }

      const items = await this.queryMis(chList);
      const bySymbol = new Map<string, TwseMsgItem>();
      for (const item of items) {
        if (item.c && item.n) {
          bySymbol.set(item.c.toUpperCase(), item);
          if (item.ex === 'tse' || item.ex === 'otc') {
            this.marketCache.set(item.c.toUpperCase(), item.ex);
          }
        }
      }

      const now = Date.now();
      for (const target of this.targets) {
        const sym = target.symbol.toUpperCase();
        const item = bySymbol.get(sym);
        if (item) {
          const z = parsePositiveNum(item.z);
          const pz = parsePositiveNum(item.pz);
          const bid = parsePositiveNum(item.b);
          const ask = parsePositiveNum(item.a);
          const mid = bid && ask ? (bid + ask) / 2 : bid || ask || null;
          const prevClose = parsePositiveNum(item.y);

          let price = z ?? pz ?? mid ?? prevClose;
          if (!price) {
            const yf = await this.yahooFallback(sym, this.marketCache.get(sym));
            if (yf) {
              this.emitQuote(target, yf.price, yf.prevClose, item.n || target.displayName, now);
              continue;
            }
          }

          if (price) {
            const basePrev = prevClose ?? price;
            this.emitQuote(
              target,
              price,
              basePrev,
              item.n || target.displayName,
              now,
              parsePositiveNum(item.h) ?? undefined,
              parsePositiveNum(item.l) ?? undefined,
              parsePositiveNum(item.v) ?? undefined,
            );
            continue;
          }
        }

        // Full Yahoo fallback when MIS returns nothing for a symbol
        const yf = await this.yahooFallback(sym, this.marketCache.get(sym));
        if (yf) {
          this.emitQuote(target, yf.price, yf.prevClose, target.displayName, now);
        }
      }

      this.health.status = 'polling';
      this.health.lastError = null;
    } catch (err) {
      this.health.status = 'degraded';
      this.health.lastError = err instanceof Error ? err.message : String(err);
    }
  }

  private emitQuote(
    target: SubscriptionTarget,
    price: number,
    prevClose: number,
    name: string,
    now: number,
    dayHigh?: number,
    dayLow?: number,
    volume?: number,
  ): void {
    const change = price - prevClose;
    const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;
    this.tickTimestamps.push(now);
    this.health.lastUpdateAt = now;
    this.onQuote({
      key: target.key,
      symbol: target.symbol,
      categoryId: target.categoryId,
      name: target.displayName || name,
      price,
      prevClose,
      change,
      changePercent,
      dayHigh,
      dayLow,
      volume,
      currency: 'TWD',
      provider: 'twse',
      updatedAt: now,
      isLiveStream: false,
    });
  }

  private async yahooFallback(symbol: string, market?: 'tse' | 'otc'): Promise<{ price: number; prevClose: number; name?: string } | null> {
    const suffixes = market === 'otc' ? ['.TWO', '.TW'] : ['.TW', '.TWO'];
    for (const sfx of suffixes) {
      const data = await this.yahoo.fetchSingleChart(`${symbol}${sfx}`, '1D');
      const meta = data?.chart?.result?.[0]?.meta;
      if (meta?.regularMarketPrice) {
        return {
          price: meta.regularMarketPrice,
          prevClose: meta.chartPreviousClose || meta.previousClose || meta.regularMarketPrice,
          name: meta.shortName,
        };
      }
    }
    return null;
  }

  public async getHistory(symbol: string, range: HistoryRange, market?: string): Promise<HistoricalPoint[]> {
    const clean = symbol.trim().toUpperCase().replace(/\.TWO?$/i, '');
    const mkt = market || this.marketCache.get(clean);
    const suffixes = mkt === 'otc' ? ['.TWO', '.TW'] : ['.TW', '.TWO'];
    for (const sfx of suffixes) {
      const pts = await this.yahoo.getHistory(`${clean}${sfx}`, range);
      if (pts.length > 0) return pts;
    }
    return [];
  }

  public async search(query: string): Promise<SearchResult[]> {
    const q = query.trim().toUpperCase().replace(/\.TWO?$/i, '');
    if (!q) return [];

    const results: SearchResult[] = [];

    // Direct Taiwanese stock code lookup via TWSE MIS
    if (/^[0-9]{4,6}[A-Z]?$/.test(q)) {
      try {
        const items = await this.queryMis([`tse_${q}.tw`, `otc_${q}.tw`]);
        for (const item of items) {
          if (!item.c || !item.n) continue;
          const price =
            parsePositiveNum(item.z) ??
            parsePositiveNum(item.pz) ??
            parsePositiveNum(item.y) ??
            undefined;
          const prev = parsePositiveNum(item.y);
          const pct = price && prev ? ((price - prev) / prev) * 100 : undefined;
          results.push({
            symbol: item.c,
            name: item.n,
            categoryId: 'tw_stock',
            market: item.ex === 'otc' ? 'otc' : 'tse',
            currency: 'TWD',
            price,
            changePercent: pct,
          });
        }
      } catch {
        // fallback below
      }
    }

    // Match popular TW stocks if searching by Chinese name or prefix
    for (const pop of TW_POPULAR) {
      if (
        (pop.symbol.includes(q) || pop.name.includes(query.trim())) &&
        !results.some((r) => r.symbol === pop.symbol)
      ) {
        results.push({
          symbol: pop.symbol,
          name: pop.name,
          categoryId: 'tw_stock',
          market: pop.market,
          currency: 'TWD',
        });
      }
    }

    return results.slice(0, 6);
  }
}
