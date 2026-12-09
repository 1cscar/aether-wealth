import { HistoricalPoint, HistoryRange, LiveQuote, ProviderHealth, SearchResult, SubscriptionTarget } from './types.js';

const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta: {
        symbol: string;
        shortName?: string;
        longName?: string;
        currency?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketVolume?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
        }>;
      };
    }>;
  };
}

export class YahooProvider {
  private targets: SubscriptionTarget[] = [];
  private pollTimer: NodeJS.Timeout | null = null;
  private fxTimer: NodeJS.Timeout | null = null;
  private fxRate = 32.5;
  private tickTimestamps: number[] = [];
  private health: ProviderHealth = {
    provider: 'yahoo',
    label: 'Yahoo Finance (US & FX)',
    status: 'offline',
    mode: 'REST Polling (3s Equities / 30s FX)',
    lastUpdateAt: null,
    lastError: null,
    subscribedCount: 0,
    ticksPerMinute: 0,
  };

  constructor(
    private onQuote: (quote: LiveQuote) => void,
    private onFxRate: (rate: number) => void,
  ) {}

  public getFxRate(): number {
    return this.fxRate;
  }

  public getHealth(): ProviderHealth {
    const cutoff = Date.now() - 60_000;
    this.tickTimestamps = this.tickTimestamps.filter((t) => t >= cutoff);
    return {
      ...this.health,
      subscribedCount: this.targets.length,
      ticksPerMinute: this.tickTimestamps.length,
    };
  }

  public startFxPolling(): void {
    this.fetchFxRate();
    if (!this.fxTimer) {
      this.fxTimer = setInterval(() => this.fetchFxRate(), 30_000);
    }
  }

  public async fetchFxRate(): Promise<number> {
    try {
      const res = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/TWD=X?interval=1d&range=1d', {
        headers: { 'User-Agent': USER_AGENT },
      });
      if (!res.ok) return this.fxRate;
      const data = (await res.json()) as YahooChartResponse;
      const rate = data.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (rate && rate > 15 && rate < 60) {
        this.fxRate = rate;
        this.onFxRate(rate);
      }
    } catch {
      // keep previous rate
    }
    return this.fxRate;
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

    await this.pollOnce();
    this.pollTimer = setInterval(() => {
      this.pollOnce();
    }, 3000);
  }

  public async fetchSingleChart(yahooSymbol: string, range: HistoryRange = '1D'): Promise<YahooChartResponse | null> {
    const map: Record<HistoryRange, { interval: string; range: string }> = {
      '1D': { interval: '5m', range: '1d' },
      '1W': { interval: '1h', range: '5d' },
      '1M': { interval: '1d', range: '1mo' },
      '3M': { interval: '1d', range: '3mo' },
      '1Y': { interval: '1wk', range: '1y' },
      ALL: { interval: '1wk', range: '5y' },
    };
    const cfg = map[range] || map['1M'];
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${cfg.interval}&range=${cfg.range}`;
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) return null;
      return (await res.json()) as YahooChartResponse;
    } catch {
      return null;
    }
  }

  private async pollOnce(): Promise<void> {
    if (this.targets.length === 0) return;

    await Promise.all(
      this.targets.map(async (target) => {
        try {
          const data = await this.fetchSingleChart(target.symbol, '1D');
          const meta = data?.chart?.result?.[0]?.meta;
          if (!meta || typeof meta.regularMarketPrice !== 'number') return;

          const price = meta.regularMarketPrice;
          const prevClose = meta.chartPreviousClose || meta.previousClose || price;
          const change = price - prevClose;
          const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;
          const now = Date.now();

          this.tickTimestamps.push(now);
          this.health.lastUpdateAt = now;
          this.health.lastError = null;
          this.health.status = 'polling';

          this.onQuote({
            key: target.key,
            symbol: target.symbol,
            categoryId: target.categoryId,
            name: target.displayName || meta.shortName || target.symbol,
            price,
            prevClose,
            change,
            changePercent,
            dayHigh: meta.regularMarketDayHigh,
            dayLow: meta.regularMarketDayLow,
            volume: meta.regularMarketVolume,
            currency: (meta.currency === 'TWD' ? 'TWD' : 'USD'),
            provider: 'yahoo',
            updatedAt: now,
            isLiveStream: false,
          });
        } catch (err) {
          this.health.status = 'degraded';
          this.health.lastError = err instanceof Error ? err.message : String(err);
        }
      }),
    );
  }

  public async getHistory(yahooSymbol: string, range: HistoryRange): Promise<HistoricalPoint[]> {
    const data = await this.fetchSingleChart(yahooSymbol, range);
    const result = data?.chart?.result?.[0];
    if (!result || !result.timestamp) return [];

    const timestamps = result.timestamp;
    const q = result.indicators?.quote?.[0];
    if (!q || !q.close) return [];

    const points: HistoricalPoint[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const close = q.close[i];
      if (close === null || close === undefined || Number.isNaN(close)) continue;
      const time = timestamps[i] * 1000;
      const d = new Date(time);
      const label =
        range === '1D'
          ? d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
          : range === 'ALL'
            ? `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`
            : d.toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit' });
      points.push({
        time,
        label,
        close,
        open: q.open?.[i] ?? close,
        high: q.high?.[i] ?? close,
        low: q.low?.[i] ?? close,
      });
    }
    return points;
  }

  public async search(query: string): Promise<SearchResult[]> {
    const q = query.trim();
    if (!q) return [];
    try {
      const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=6&newsCount=0`;
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        quotes?: Array<{
          symbol: string;
          shortname?: string;
          longname?: string;
          exchange?: string;
          quoteType?: string;
        }>;
      };
      const filtered = (data.quotes || [])
        .filter((item) => item.symbol && ['EQUITY', 'ETF', 'INDEX'].includes(item.quoteType || ''))
        .slice(0, 5);

      const enriched = await Promise.all(
        filtered.map(async (item): Promise<SearchResult> => {
          const chart = await this.fetchSingleChart(item.symbol, '1D');
          const meta = chart?.chart?.result?.[0]?.meta;
          const price = meta?.regularMarketPrice;
          const prev = meta?.chartPreviousClose || meta?.previousClose;
          const pct = price && prev ? ((price - prev) / prev) * 100 : undefined;
          return {
            symbol: item.symbol,
            name: item.shortname || item.longname || item.symbol,
            categoryId: 'us_stock',
            market: item.exchange || 'US',
            currency: 'USD',
            price,
            changePercent: pct,
          };
        }),
      );
      return enriched;
    } catch {
      return [];
    }
  }
}
