import { WebSocket, WebSocketServer } from 'ws';
import type { Server as HttpServer } from 'node:http';
import { repository } from '../db/repository.js';
import { BinanceProvider } from '../providers/binance.js';
import { ManualProvider } from '../providers/manual.js';
import { TwseProvider } from '../providers/twse.js';
import { resolveTradingViewLogo } from '../providers/tradingviewLogo.js';
import { HistoricalPoint, HistoryRange, LiveQuote, makeQuoteKey, ProviderHealth, SearchResult, SubscriptionTarget } from '../providers/types.js';
import { YahooProvider } from '../providers/yahoo.js';

export class QuoteEngine {
  private quotes = new Map<string, LiveQuote>();
  private sparklines = new Map<string, number[]>();
  private wss: WebSocketServer | null = null;
  private broadcastTimer: NodeJS.Timeout | null = null;
  private intervalMs = 200;
  private tickSeq = 0;

  private binance: BinanceProvider;
  private yahoo: YahooProvider;
  private twse: TwseProvider;
  private manual: ManualProvider;

  constructor() {
    this.binance = new BinanceProvider((q) => this.handleQuoteUpdate(q));
    this.yahoo = new YahooProvider(
      (q) => this.handleQuoteUpdate(q),
      () => {},
    );
    this.twse = new TwseProvider((q) => this.handleQuoteUpdate(q), this.yahoo);
    this.manual = new ManualProvider((q) => this.handleQuoteUpdate(q));
  }

  public async start(httpServer: HttpServer): Promise<void> {
    const settings = repository.getSettings();
    this.intervalMs = settings.refresh_interval_ms || 200;

    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    this.wss.on('connection', (client) => {
      // Send immediate snapshot on connect
      this.sendSnapshotToClient(client);
    });

    this.yahoo.startFxPolling();
    await this.syncSubscriptions();
    this.restartBroadcaster();
  }

  public setBroadcastInterval(ms: number): void {
    this.intervalMs = Math.min(5000, Math.max(200, ms));
    this.restartBroadcaster();
  }

  private restartBroadcaster(): void {
    if (this.broadcastTimer) {
      clearInterval(this.broadcastTimer);
    }
    this.broadcastTimer = setInterval(() => {
      this.broadcastTick();
    }, this.intervalMs);
  }

  private handleQuoteUpdate(quote: LiveQuote): void {
    this.quotes.set(quote.key, quote);
  }

  public async syncSubscriptions(): Promise<void> {
    const holdings = repository.listHoldings();
    const categories = new Map(repository.listCategories().map((c) => [c.id, c]));

    const binanceTargets: SubscriptionTarget[] = [];
    const yahooTargets: SubscriptionTarget[] = [];
    const twseTargets: SubscriptionTarget[] = [];
    const manualTargets: SubscriptionTarget[] = [];

    const activeKeys = new Set<string>();

    for (const h of holdings) {
      const cat = categories.get(h.category_id);
      const provider = cat?.quote_provider || 'manual';
      const key = makeQuoteKey(h.category_id, h.symbol);
      activeKeys.add(key);

      const target: SubscriptionTarget = {
        key,
        symbol: h.symbol,
        categoryId: h.category_id,
        market: h.market,
        displayName: h.display_name,
        currency: h.quote_currency,
        manualPrice: h.manual_price,
      };

      if (provider === 'binance') binanceTargets.push(target);
      else if (provider === 'yahoo') yahooTargets.push(target);
      else if (provider === 'twse') twseTargets.push(target);
      else manualTargets.push(target);
    }

    // Remove stale quotes
    for (const k of this.quotes.keys()) {
      if (!activeKeys.has(k)) {
        this.quotes.delete(k);
      }
    }

    await Promise.all([
      this.binance.setSubscriptions(binanceTargets),
      this.yahoo.setSubscriptions(yahooTargets),
      this.twse.setSubscriptions(twseTargets),
      Promise.resolve(this.manual.setSubscriptions(manualTargets)),
    ]);

    // Preload 7d sparklines in background
    this.refreshSparklines(holdings).catch(() => {});
  }

  private async refreshSparklines(holdings: ReturnType<typeof repository.listHoldings>): Promise<void> {
    await Promise.all(
      holdings.map(async (h) => {
        const key = makeQuoteKey(h.category_id, h.symbol);
        if (this.sparklines.has(key)) return;
        const pts = await this.getHistory(h.symbol, h.category_id, '1W', h.market);
        if (pts.length >= 2) {
          this.sparklines.set(
            key,
            pts.slice(-24).map((p) => p.close),
          );
        }
      }),
    );
  }

  private buildPayload() {
    this.tickSeq += 1;
    const quotesObj: Record<string, LiveQuote> = {};
    for (const [k, v] of this.quotes.entries()) {
      quotesObj[k] = v;
    }
    const sparklinesObj: Record<string, number[]> = {};
    for (const [k, v] of this.sparklines.entries()) {
      sparklinesObj[k] = v;
    }

    return JSON.stringify({
      type: 'tick',
      seq: this.tickSeq,
      timestamp: Date.now(),
      intervalMs: this.intervalMs,
      fxRate: this.yahoo.getFxRate(),
      quotes: quotesObj,
      sparklines: sparklinesObj,
      providerHealth: this.getProviderHealth(),
    });
  }

  private sendSnapshotToClient(client: WebSocket): void {
    if (client.readyState === WebSocket.OPEN) {
      client.send(this.buildPayload());
    }
  }

  private broadcastTick(): void {
    if (!this.wss || this.wss.clients.size === 0) return;
    const payload = this.buildPayload();
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  public getFxRate(): number {
    return this.yahoo.getFxRate();
  }

  public getAllQuotes(): Record<string, LiveQuote> {
    return Object.fromEntries(this.quotes.entries());
  }

  public getAllSparklines(): Record<string, number[]> {
    return Object.fromEntries(this.sparklines.entries());
  }

  public getProviderHealth(): ProviderHealth[] {
    return [
      this.binance.getHealth(),
      this.twse.getHealth(),
      this.yahoo.getHealth(),
      this.manual.getHealth(),
    ];
  }

  public getClientCount(): number {
    return this.wss ? this.wss.clients.size : 0;
  }

  public getIntervalMs(): number {
    return this.intervalMs;
  }

  public async search(query: string, categoryId?: string): Promise<SearchResult[]> {
    const q = query.trim();
    if (!q) return [];

    let rawResults: SearchResult[] = [];
    if (categoryId === 'tw_stock') rawResults = await this.twse.search(q);
    else if (categoryId === 'us_stock') rawResults = await this.yahoo.search(q);
    else if (categoryId === 'crypto') rawResults = await this.binance.search(q);
    else {
      const [tw, us, cr] = await Promise.all([
        this.twse.search(q),
        this.yahoo.search(q),
        this.binance.search(q),
      ]);
      rawResults = [...tw.slice(0, 3), ...us.slice(0, 3), ...cr.slice(0, 3)];
    }

    return Promise.all(
      rawResults.map(async (item) => ({
        ...item,
        logo_url: await resolveTradingViewLogo(item.symbol, item.categoryId, item.market, item.currency),
      })),
    );
  }

  public async getHistory(
    symbol: string,
    categoryId: string,
    range: HistoryRange,
    market?: string,
  ): Promise<HistoricalPoint[]> {
    const cat = repository.listCategories().find((c) => c.id === categoryId);
    const provider = cat?.quote_provider || 'manual';

    if (provider === 'binance') {
      return this.binance.getHistory(symbol, range);
    }
    if (provider === 'twse') {
      return this.twse.getHistory(symbol, range, market);
    }
    if (provider === 'yahoo') {
      return this.yahoo.getHistory(symbol, range);
    }
    return [];
  }
}
