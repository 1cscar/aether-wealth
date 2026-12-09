import WebSocket from 'ws';
import { HistoricalPoint, HistoryRange, LiveQuote, ProviderHealth, SearchResult, SubscriptionTarget } from './types.js';

const POPULAR_CRYPTO: Array<{ symbol: string; name: string }> = [
  { symbol: 'BTCUSDT', name: 'Bitcoin (BTC)' },
  { symbol: 'ETHUSDT', name: 'Ethereum (ETH)' },
  { symbol: 'SOLUSDT', name: 'Solana (SOL)' },
  { symbol: 'BNBUSDT', name: 'BNB (BNB)' },
  { symbol: 'XRPUSDT', name: 'XRP (XRP)' },
  { symbol: 'ADAUSDT', name: 'Cardano (ADA)' },
  { symbol: 'DOGEUSDT', name: 'Dogecoin (DOGE)' },
  { symbol: 'AVAXUSDT', name: 'Avalanche (AVAX)' },
  { symbol: 'LINKUSDT', name: 'Chainlink (LINK)' },
  { symbol: 'SUIUSDT', name: 'Sui (SUI)' },
  { symbol: 'TONUSDT', name: 'Toncoin (TON)' },
  { symbol: 'DOTUSDT', name: 'Polkadot (DOT)' },
];

export class BinanceProvider {
  private ws: WebSocket | null = null;
  private targets = new Map<string, SubscriptionTarget>();
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectDelay = 1500;
  private tickTimestamps: number[] = [];
  private health: ProviderHealth = {
    provider: 'binance',
    label: 'Binance WebSocket',
    status: 'offline',
    mode: 'WebSocket @aggTrade + @miniTicker (Sub-200ms)',
    lastUpdateAt: null,
    lastError: null,
    subscribedCount: 0,
    ticksPerMinute: 0,
  };

  constructor(private onQuote: (quote: LiveQuote) => void) {}

  public getHealth(): ProviderHealth {
    const cutoff = Date.now() - 60_000;
    this.tickTimestamps = this.tickTimestamps.filter((t) => t >= cutoff);
    return {
      ...this.health,
      subscribedCount: this.targets.size,
      ticksPerMinute: this.tickTimestamps.length,
    };
  }

  public async setSubscriptions(targets: SubscriptionTarget[]): Promise<void> {
    const nextMap = new Map<string, SubscriptionTarget>();
    for (const t of targets) {
      nextMap.set(t.symbol.toUpperCase(), t);
    }

    const prevSymbols = Array.from(this.targets.keys()).sort().join(',');
    const nextSymbols = Array.from(nextMap.keys()).sort().join(',');
    this.targets = nextMap;

    if (this.targets.size === 0) {
      this.closeWs();
      this.health.status = 'offline';
      return;
    }

    if (prevSymbols !== nextSymbols || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      await this.fetchInitialRestSnapshots();
      this.connectWs();
    }
  }

  private async fetchInitialRestSnapshots(): Promise<void> {
    const symbols = Array.from(this.targets.keys());
    if (symbols.length === 0) return;

    await Promise.all(
      symbols.map(async (sym) => {
        try {
          const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`);
          if (!res.ok) return;
          const data = (await res.json()) as {
            symbol: string;
            lastPrice: string;
            prevClosePrice: string;
            openPrice: string;
            highPrice: string;
            lowPrice: string;
            volume: string;
            priceChange: string;
            priceChangePercent: string;
          };
          const target = this.targets.get(sym);
          if (!target) return;
          const price = Number(data.lastPrice);
          const prevClose = Number(data.openPrice || data.prevClosePrice || price);
          const change = price - prevClose;
          const changePercent = prevClose > 0 ? (change / prevClose) * 100 : Number(data.priceChangePercent || 0);

          this.health.lastUpdateAt = Date.now();
          this.health.lastError = null;
          this.onQuote({
            key: target.key,
            symbol: target.symbol,
            categoryId: target.categoryId,
            name: target.displayName,
            price,
            prevClose,
            change,
            changePercent,
            dayHigh: Number(data.highPrice),
            dayLow: Number(data.lowPrice),
            volume: Number(data.volume),
            currency: target.currency || 'USDT',
            provider: 'binance',
            updatedAt: Date.now(),
            isLiveStream: true,
          });
        } catch (err) {
          this.health.lastError = err instanceof Error ? err.message : String(err);
        }
      }),
    );
  }

  private closeWs(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.close();
      } catch {
        // ignore close error
      }
      this.ws = null;
    }
  }

  private connectWs(): void {
    this.closeWs();
    const symbols = Array.from(this.targets.keys());
    if (symbols.length === 0) return;

    const streams = symbols
      .flatMap((s) => [`${s.toLowerCase()}@aggTrade`, `${s.toLowerCase()}@miniTicker`])
      .join('/');

    const url = `wss://stream.binance.com:9443/stream?streams=${streams}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    const openCache = new Map<string, { open: number; high: number; low: number; volume: number }>();

    ws.on('open', () => {
      this.reconnectDelay = 1500;
      this.health.status = 'connected';
      this.health.lastError = null;
    });

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as { stream?: string; data?: Record<string, unknown> };
        const d = parsed.data;
        if (!d || typeof d.s !== 'string') return;
        const sym = d.s.toUpperCase();
        const target = this.targets.get(sym);
        if (!target) return;

        const now = Date.now();
        this.tickTimestamps.push(now);
        this.health.lastUpdateAt = now;
        this.health.status = 'connected';

        if (d.e === '24hrMiniTicker') {
          const price = Number(d.c);
          const open = Number(d.o);
          const high = Number(d.h);
          const low = Number(d.l);
          const volume = Number(d.v);
          openCache.set(sym, { open, high, low, volume });
          const change = price - open;
          const changePercent = open > 0 ? (change / open) * 100 : 0;

          this.onQuote({
            key: target.key,
            symbol: target.symbol,
            categoryId: target.categoryId,
            name: target.displayName,
            price,
            prevClose: open,
            change,
            changePercent,
            dayHigh: high,
            dayLow: low,
            volume,
            currency: target.currency || 'USDT',
            provider: 'binance',
            updatedAt: now,
            sourceTimestamp: Number(d.E || now),
            isLiveStream: true,
          });
        } else if (d.e === 'aggTrade') {
          const price = Number(d.p);
          const cached = openCache.get(sym);
          const prevClose = cached?.open ?? price;
          const change = price - prevClose;
          const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;

          this.onQuote({
            key: target.key,
            symbol: target.symbol,
            categoryId: target.categoryId,
            name: target.displayName,
            price,
            prevClose,
            change,
            changePercent,
            dayHigh: cached?.high,
            dayLow: cached?.low,
            volume: cached?.volume,
            currency: target.currency || 'USDT',
            provider: 'binance',
            updatedAt: now,
            sourceTimestamp: Number(d.T || d.E || now),
            isLiveStream: true,
          });
        }
      } catch {
        // ignore malformed frame
      }
    });

    ws.on('error', (err) => {
      this.health.status = 'degraded';
      this.health.lastError = err.message;
    });

    ws.on('close', () => {
      if (this.targets.size === 0) {
        this.health.status = 'offline';
        return;
      }
      this.health.status = 'degraded';
      this.reconnectTimer = setTimeout(() => {
        this.reconnectDelay = Math.min(15_000, this.reconnectDelay * 1.5);
        this.connectWs();
      }, this.reconnectDelay);
    });
  }

  public async getHistory(symbol: string, range: HistoryRange): Promise<HistoricalPoint[]> {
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
    const url = `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=${cfg.interval}&limit=${cfg.limit}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const klines = (await res.json()) as Array<[number, string, string, string, string]>;
    return klines.map((k) => {
      const time = k[0];
      const d = new Date(time);
      const label =
        range === '1D'
          ? d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
          : range === 'ALL'
            ? `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`
            : d.toLocaleDateString('zh-TW', { month: '2-digit', day: '2-digit' });
      return {
        time,
        label,
        open: Number(k[1]),
        high: Number(k[2]),
        low: Number(k[3]),
        close: Number(k[4]),
      };
    });
  }

  public async search(query: string): Promise<SearchResult[]> {
    const q = query.trim().toUpperCase();
    const matches = POPULAR_CRYPTO.filter(
      (c) => c.symbol.includes(q) || c.name.toUpperCase().includes(q),
    );

    const candidateSymbol = q.endsWith('USDT') ? q : `${q}USDT`;
    if (q.length >= 2 && !matches.some((m) => m.symbol === candidateSymbol)) {
      matches.unshift({ symbol: candidateSymbol, name: `${q.replace(/USDT$/, '')} (Binance)` });
    }

    const limited = matches.slice(0, 6);
    const enriched = await Promise.all(
      limited.map(async (item): Promise<SearchResult | null> => {
        try {
          const res = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(item.symbol)}`);
          if (!res.ok) return null;
          const d = (await res.json()) as { lastPrice: string; priceChangePercent: string };
          return {
            symbol: item.symbol,
            name: item.name,
            categoryId: 'crypto',
            market: 'BINANCE',
            currency: 'USDT',
            price: Number(d.lastPrice),
            changePercent: Number(d.priceChangePercent),
          };
        } catch {
          return null;
        }
      }),
    );

    return enriched.filter((x): x is SearchResult => x !== null);
  }
}
