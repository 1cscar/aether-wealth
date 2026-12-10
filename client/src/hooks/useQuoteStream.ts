import { useEffect, useRef, useState } from 'react';
import { Holding, LiveQuote, ProviderHealth, RuntimeMode } from '../types';
import { cloudClient } from '../sync/cloudClient';
import { makeQuoteKey } from '../utils/format';

export type PriceDirection = 'up' | 'down' | 'flat';

interface TickPayload {
  type: 'tick';
  seq: number;
  timestamp: number;
  intervalMs: number;
  fxRate: number;
  quotes: Record<string, LiveQuote>;
  sparklines: Record<string, number[]>;
  providerHealth: ProviderHealth[];
}

export function useQuoteStream(runtimeMode: RuntimeMode, holdings: Holding[]) {
  const [quotes, setQuotes] = useState<Record<string, LiveQuote>>({});
  const [sparklines, setSparklines] = useState<Record<string, number[]>>({});
  const [fxRate, setFxRate] = useState<number>(32.5);
  const [intervalMs, setIntervalMs] = useState<number>(200);
  const [providerHealth, setProviderHealth] = useState<ProviderHealth[]>([]);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [lastTickAt, setLastTickAt] = useState<number>(0);
  const [measuredIntervalMs, setMeasuredIntervalMs] = useState<number>(200);
  const [directions, setDirections] = useState<Record<string, { dir: PriceDirection; seq: number }>>({});

  const prevPricesRef = useRef<Record<string, number>>({});
  const lastMsgTimeRef = useRef<number>(0);
  const seqRef = useRef<number>(0);

  const applyQuotesBatch = (incoming: Record<string, LiveQuote>) => {
    const now = Date.now();
    if (lastMsgTimeRef.current > 0) {
      const delta = now - lastMsgTimeRef.current;
      setMeasuredIntervalMs((prev) => Math.round(prev * 0.7 + delta * 0.3));
    }
    lastMsgTimeRef.current = now;

    const nextDirs: Record<string, { dir: PriceDirection; seq: number }> = {};
    let changed = false;
    seqRef.current += 1;
    const currentSeq = seqRef.current;

    for (const [k, q] of Object.entries(incoming)) {
      const prev = prevPricesRef.current[k];
      if (prev !== undefined && prev !== q.price) {
        nextDirs[k] = { dir: q.price > prev ? 'up' : 'down', seq: currentSeq };
        changed = true;
      }
      prevPricesRef.current[k] = q.price;
    }

    if (changed) {
      setDirections((prev) => ({ ...prev, ...nextDirs }));
    }
    setQuotes(incoming);
    setLastTickAt(now);
  };

  // Server mode: connect to local /ws 200ms stream
  useEffect(() => {
    if (runtimeMode !== 'server') return;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (!unmounted) setWsConnected(true);
      };

      ws.onmessage = (ev) => {
        if (unmounted) return;
        try {
          const data = JSON.parse(ev.data) as TickPayload;
          if (data.type !== 'tick') return;
          applyQuotesBatch(data.quotes);
          if (data.sparklines) setSparklines(data.sparklines);
          if (data.fxRate) setFxRate(data.fxRate);
          if (data.intervalMs) setIntervalMs(data.intervalMs);
          if (data.providerHealth) setProviderHealth(data.providerHealth);
        } catch {
          // ignore
        }
      };

      ws.onerror = () => ws?.close();
      ws.onclose = () => {
        if (unmounted) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(connect, 1500);
      };
    };

    connect();
    return () => {
      unmounted = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [runtimeMode]);

  // Cloud Standalone mode (GitHub Pages):
  // Direct Binance 200ms WS for Crypto + TradingView Global Scanner batch (3s) for TW/US Stocks + OpenFX!
  const cryptoKeySig = holdings
    .filter((h) => h.category_id === 'crypto')
    .map((h) => h.symbol.toUpperCase())
    .sort()
    .join(',');

  const stockKeySig = holdings
    .filter((h) => h.category_id === 'tw_stock' || h.category_id === 'us_stock')
    .map((h) => `${h.category_id}:${h.symbol.toUpperCase()}`)
    .sort()
    .join(',');

  useEffect(() => {
    if (runtimeMode !== 'cloud') return;

    const cloudState = cloudClient.getReadState();
    const bufferQuotes: Record<string, LiveQuote> = { ...cloudState.quoteCache };
    let latestFx = cloudState.fxRate || 32.5;
    setFxRate(latestFx);
    applyQuotesBatch({ ...bufferQuotes });

    let cancelled = false;
    let binanceTicks = 0;
    let stockTicks = 0;
    let pollingStocks = false;
    let lastPersistAt = 0;

    const persistQuotes = (force = false) => {
      if (Object.keys(bufferQuotes).length === 0) return;
      const now = Date.now();
      if (!force && now - lastPersistAt < 8_000) return;
      lastPersistAt = now;
      cloudClient.saveQuoteCache({ ...bufferQuotes }, latestFx);
    };

    const refreshFx = () => {
      cloudClient.fetchPublicFxRate().then((r) => {
        if (!cancelled && r && Number.isFinite(r) && r > 15) {
          latestFx = r;
          setFxRate(r);
          persistQuotes(true);
        }
      });
    };
    refreshFx();

    const twCount = holdings.filter((h) => h.category_id === 'tw_stock').length;
    const usCount = holdings.filter((h) => h.category_id === 'us_stock').length;
    const cryptoHoldings = holdings.filter((h) => h.category_id === 'crypto');

    const updateHealth = (wsStatus: 'connected' | 'polling' | 'offline', stockTs: number | null) => {
      if (cancelled) return;
      setProviderHealth([
        {
          provider: 'binance',
          label: 'Binance WebSocket (直連)',
          status: cryptoHoldings.length === 0 ? 'polling' : wsStatus,
          mode: 'Cloud Direct WS 200ms',
          lastUpdateAt: cryptoHoldings.length > 0 ? Date.now() : null,
          lastError: null,
          subscribedCount: cryptoHoldings.length,
          ticksPerMinute: binanceTicks,
        },
        {
          provider: 'twse',
          label: '台股 TradingView 即時批次 (3s)',
          status: twCount > 0 && stockTs ? 'connected' : 'polling',
          mode: '瀏覽器直連 TradingView Scanner (3s)',
          lastUpdateAt: stockTs,
          lastError: null,
          subscribedCount: twCount,
          ticksPerMinute: stockTicks,
        },
        {
          provider: 'yahoo',
          label: '美股 TradingView 即時批次 (3s)',
          status: usCount > 0 && stockTs ? 'connected' : 'polling',
          mode: '瀏覽器直連 TradingView Scanner (3s)',
          lastUpdateAt: stockTs,
          lastError: null,
          subscribedCount: usCount,
          ticksPerMinute: stockTicks,
        },
      ]);
    };

    const stockHoldings = holdings.filter(
      (h) => h.category_id === 'tw_stock' || h.category_id === 'us_stock',
    );

    const pollStocks = async () => {
      if (stockHoldings.length === 0) {
        if (cryptoHoldings.length === 0) setWsConnected(true);
        updateHealth('polling', null);
        return;
      }
      if (pollingStocks) return;
      pollingStocks = true;
      try {
        const result = await cloudClient.fetchBatchStockQuotesCloud(stockHoldings);
        if (cancelled) return;
        const entries = Object.entries(result.quotes);
        if (entries.length > 0) {
          for (const [key, quote] of entries) {
            bufferQuotes[key] = quote;
          }
          stockTicks += entries.length;
          if (Object.keys(result.sparklines).length > 0) {
            setSparklines((prev) => {
              const merged = { ...prev };
              for (const [k, pts] of Object.entries(result.sparklines)) {
                if (!merged[k] || merged[k].length <= 2 || pts.length > 2) {
                  merged[k] = pts;
                }
              }
              return merged;
            });
          }
          applyQuotesBatch({ ...bufferQuotes });
          persistQuotes(true);
          if (cryptoHoldings.length === 0) setWsConnected(true);
          updateHealth(cryptoHoldings.length > 0 ? 'connected' : 'polling', Date.now());
        } else {
          updateHealth(cryptoHoldings.length > 0 ? 'connected' : 'polling', null);
        }
      } finally {
        pollingStocks = false;
      }
    };

    pollStocks();
    const stockTimer = window.setInterval(pollStocks, 3_000);

    const handleResumeSync = () => {
      if (document.hidden) return;
      pollStocks();
      refreshFx();
    };
    const handleBeforeUnload = () => {
      persistQuotes(true);
    };
    window.addEventListener('focus', handleResumeSync);
    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('beforeunload', handleBeforeUnload);

    let ws: WebSocket | null = null;
    let tickTimer: number | null = null;

    if (cryptoHoldings.length > 0) {
      const streams = cryptoHoldings
        .flatMap((h) => [`${h.symbol.toLowerCase()}@miniTicker`, `${h.symbol.toLowerCase()}@aggTrade`])
        .join('/');

      ws = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${streams}`);
      const openMap = new Map<string, number>();
      let dirty = false;

      ws.onopen = () => {
        if (!cancelled) {
          setWsConnected(true);
          updateHealth('connected', Date.now());
        }
      };
      ws.onclose = () => {
        if (!cancelled) {
          setWsConnected(false);
          updateHealth('offline', Date.now());
        }
      };
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as { data?: Record<string, unknown> };
          const d = parsed.data;
          if (!d || typeof d.s !== 'string') return;
          const sym = d.s.toUpperCase();
          const key = makeQuoteKey('crypto', sym);
          const target = cryptoHoldings.find((h) => h.symbol.toUpperCase() === sym);
          if (!target) return;

          if (d.e === '24hrMiniTicker' || d.e === 'aggTrade') {
            const price = Number(d.e === '24hrMiniTicker' ? d.c : d.p);
            const open =
              d.e === '24hrMiniTicker'
                ? Number(d.o)
                : openMap.get(sym) || bufferQuotes[key]?.prevClose || price;
            if (d.e === '24hrMiniTicker') openMap.set(sym, open);
            bufferQuotes[key] = {
              key,
              symbol: sym,
              categoryId: 'crypto',
              name: target.display_name,
              price,
              prevClose: open,
              change: price - open,
              changePercent: open > 0 ? ((price - open) / open) * 100 : 0,
              currency: 'USDT',
              provider: 'binance',
              updatedAt: Date.now(),
              isLiveStream: true,
            };
            binanceTicks += 1;
            dirty = true;
          }
        } catch {
          // ignore
        }
      };

      tickTimer = window.setInterval(() => {
        if (dirty) {
          dirty = false;
          applyQuotesBatch({ ...bufferQuotes });
          persistQuotes(false);
        }
      }, 200);
    } else {
      setWsConnected(true);
      updateHealth('polling', Date.now());
    }

    return () => {
      cancelled = true;
      window.clearInterval(stockTimer);
      window.removeEventListener('focus', handleResumeSync);
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (tickTimer) window.clearInterval(tickTimer);
      persistQuotes(true);
      ws?.close();
    };
  }, [runtimeMode, cryptoKeySig, stockKeySig]);

  return {
    quotes,
    sparklines,
    fxRate,
    intervalMs,
    measuredIntervalMs,
    providerHealth,
    wsConnected,
    lastTickAt,
    directions,
  };
}
