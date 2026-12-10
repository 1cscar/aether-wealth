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
  const [intervalMs] = useState<number>(200);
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
      // Ignore sleep/background gaps > 5s so wakeup doesn't spike latency display
      if (delta > 0 && delta <= 5_000) {
        setMeasuredIntervalMs((prev) => Math.max(50, Math.round(prev * 0.7 + delta * 0.3)));
      }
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
    setQuotes({ ...incoming });
    setLastTickAt(now);
  };

  // Server mode: connect to local /ws 200ms stream with wake & stale-stream watchdog
  useEffect(() => {
    if (runtimeMode !== 'server') return;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let unmounted = false;
    let lastServerMsgAt = 0;

    const connect = (force = false) => {
      if (unmounted) return;
      if (ws) {
        if (!force && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
          return;
        }
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          ws.close();
        } catch {
          // ignore
        }
        ws = null;
      }

      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(url);
      ws = socket;

      socket.onopen = () => {
        if (unmounted || ws !== socket) return;
        lastServerMsgAt = Date.now();
        setWsConnected(true);
      };

      socket.onmessage = (ev) => {
        if (unmounted || ws !== socket) return;
        lastServerMsgAt = Date.now();
        try {
          const data = JSON.parse(ev.data) as TickPayload;
          if (data.type !== 'tick') return;
          applyQuotesBatch(data.quotes);
          if (data.sparklines) setSparklines(data.sparklines);
          if (data.fxRate) setFxRate(data.fxRate);
          if (data.providerHealth) setProviderHealth(data.providerHealth);
        } catch {
          // ignore
        }
      };

      socket.onerror = () => {
        if (ws === socket) socket.close();
      };

      socket.onclose = () => {
        if (unmounted || ws !== socket) return;
        setWsConnected(false);
        reconnectTimer = window.setTimeout(() => connect(true), 1500);
      };
    };

    const handleWake = () => {
      if (document.hidden || unmounted) return;
      if (!ws || ws.readyState !== WebSocket.OPEN || (lastServerMsgAt > 0 && Date.now() - lastServerMsgAt > 8_000)) {
        connect(true);
      }
    };

    const watchdog = window.setInterval(() => {
      if (unmounted || document.hidden) return;
      if (!ws || ws.readyState !== WebSocket.OPEN || (lastServerMsgAt > 0 && Date.now() - lastServerMsgAt > 10_000)) {
        connect(true);
      }
    }, 5_000);

    window.addEventListener('focus', handleWake);
    window.addEventListener('online', handleWake);
    window.addEventListener('pageshow', handleWake);
    document.addEventListener('visibilitychange', handleWake);

    connect();
    return () => {
      unmounted = true;
      window.clearInterval(watchdog);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      window.removeEventListener('focus', handleWake);
      window.removeEventListener('online', handleWake);
      window.removeEventListener('pageshow', handleWake);
      document.removeEventListener('visibilitychange', handleWake);
      try {
        if (ws) {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          ws.close();
        }
      } catch {
        // ignore
      }
    };
  }, [runtimeMode]);

  // Cloud Standalone mode (GitHub Pages):
  // Self-healing Binance 200ms WS + REST fallback + CNYES 200ms stock loop + Live FX + Watchdog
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

  const allHoldingsSig = [cryptoKeySig, stockKeySig].filter(Boolean).join('|');

  useEffect(() => {
    if (runtimeMode !== 'cloud') return;

    const cloudState = cloudClient.getReadState();
    const bufferQuotes: Record<string, LiveQuote> = { ...cloudState.quoteCache };
    let latestFx = cloudState.fxRate || 32.5;
    setFxRate(latestFx);
    applyQuotesBatch({ ...bufferQuotes });

    const twCount = holdings.filter((h) => h.category_id === 'tw_stock').length;
    const usCount = holdings.filter((h) => h.category_id === 'us_stock').length;
    const cryptoHoldings = holdings.filter((h) => h.category_id === 'crypto');
    const stockHoldings = holdings.filter(
      (h) => h.category_id === 'tw_stock' || h.category_id === 'us_stock',
    );

    let cancelled = false;
    let binanceTicks = 0;
    let stockTicks = 0;

    // Independent stream health states
    let binanceStatus: 'connected' | 'polling' | 'offline' =
      cryptoHoldings.length === 0 ? 'polling' : 'polling';
    let lastBinanceMsgAt = 0;
    let binanceConnectStartedAt = 0;
    let binanceReconnectAttempt = 0;
    let binanceReconnectTimer: number | null = null;
    let cryptoRestInFlight = false;

    let stockInFlight = false;
    let stockInFlightSince = 0;
    let lastStockAttemptAt = 0;
    let lastStockSuccessAt = 0;
    let stockError: string | null = null;
    let stockLoopTimer: number | null = null;

    let lastPersistAt = 0;
    let lastHealthUpdateAt = 0;
    let fxInFlight = false;

    let ws: WebSocket | null = null;
    let tickTimer: number | null = null;
    const openMap = new Map<string, number>();
    let dirty = false;

    const persistQuotes = (force = false) => {
      if (Object.keys(bufferQuotes).length === 0) return;
      const now = Date.now();
      if (!force && now - lastPersistAt < 8_000) return;
      lastPersistAt = now;
      cloudClient.saveQuoteCache({ ...bufferQuotes }, latestFx);
    };

    const syncConnectionFlag = () => {
      if (cancelled) return;
      const now = Date.now();
      const hasCrypto = cryptoHoldings.length > 0;
      const hasStock = stockHoldings.length > 0;

      if (!hasCrypto && !hasStock) {
        setWsConnected(true);
        return;
      }

      const cryptoHealthy =
        hasCrypto &&
        ((binanceStatus === 'connected' && (lastBinanceMsgAt === 0 || now - lastBinanceMsgAt < 12_000)) ||
          (lastBinanceMsgAt > 0 && now - lastBinanceMsgAt < 12_000));
      const stockHealthy =
        hasStock && lastStockSuccessAt > 0 && now - lastStockSuccessAt < 10_000;

      setWsConnected(Boolean(cryptoHealthy || stockHealthy));
    };

    const updateHealth = (force = false) => {
      if (cancelled) return;
      const now = Date.now();
      if (!force && now - lastHealthUpdateAt < 1_000) return;
      lastHealthUpdateAt = now;

      const stockStatus: 'connected' | 'polling' | 'offline' =
        lastStockSuccessAt > 0 && now - lastStockSuccessAt < 10_000
          ? 'connected'
          : stockError && now - lastStockAttemptAt < 15_000
            ? 'offline'
            : 'polling';

      setProviderHealth([
        {
          provider: 'binance',
          label: 'Binance WebSocket (直連 0.2s)',
          status: cryptoHoldings.length === 0 ? 'polling' : binanceStatus,
          mode: 'Cloud Direct WS 200ms',
          lastUpdateAt: cryptoHoldings.length > 0 ? lastBinanceMsgAt || null : null,
          lastError: binanceStatus === 'offline' ? '連線中斷，自動重連與 REST 備援中' : null,
          subscribedCount: cryptoHoldings.length,
          ticksPerMinute: binanceTicks,
        },
        {
          provider: 'twse',
          label: '台股 CNYES 即時行情 (0.2s)',
          status: twCount > 0 ? stockStatus : 'polling',
          mode: 'Cloud Direct 200ms 高頻串流',
          lastUpdateAt: twCount > 0 ? lastStockSuccessAt || null : null,
          lastError: twCount > 0 ? stockError : null,
          subscribedCount: twCount,
          ticksPerMinute: stockTicks,
        },
        {
          provider: 'yahoo',
          label: '美股 CNYES 即時行情 (0.2s)',
          status: usCount > 0 ? stockStatus : 'polling',
          mode: 'Cloud Direct 200ms 高頻串流',
          lastUpdateAt: usCount > 0 ? lastStockSuccessAt || null : null,
          lastError: usCount > 0 ? stockError : null,
          subscribedCount: usCount,
          ticksPerMinute: stockTicks,
        },
      ]);
    };

    const refreshFx = () => {
      if (cancelled || fxInFlight) return;
      fxInFlight = true;
      cloudClient
        .fetchPublicFxRate()
        .then((r) => {
          if (!cancelled && r && Number.isFinite(r) && r > 15 && r < 60) {
            latestFx = r;
            setFxRate(r);
            persistQuotes(true);
          }
        })
        .catch(() => {
          // ignore
        })
        .finally(() => {
          fxInFlight = false;
        });
    };
    refreshFx();
    const fxTimer = window.setInterval(() => {
      if (!document.hidden) refreshFx();
    }, 15_000);

    const refreshSparklines = async () => {
      if (holdings.length === 0) return;
      const next = await cloudClient.fetchBatchSparklinesCloud(holdings);
      if (!cancelled && Object.keys(next).length > 0) {
        setSparklines((prev) => ({ ...prev, ...next }));
      }
    };
    refreshSparklines();
    const sparkTimer = window.setInterval(refreshSparklines, 300_000);

    const pollCryptoRestFallback = async () => {
      if (cancelled || cryptoHoldings.length === 0 || cryptoRestInFlight) return;
      cryptoRestInFlight = true;
      try {
        const restQuotes = await cloudClient.fetchBatchCryptoQuotesCloud(cryptoHoldings);
        if (cancelled) return;
        const entries = Object.entries(restQuotes);
        if (entries.length > 0) {
          for (const [key, q] of entries) {
            bufferQuotes[key] = q;
            openMap.set(q.symbol, q.prevClose);
          }
          lastBinanceMsgAt = Date.now();
          binanceTicks += entries.length;
          dirty = false;
          applyQuotesBatch({ ...bufferQuotes });
          persistQuotes(false);
          if (binanceStatus === 'offline') binanceStatus = 'polling';
          syncConnectionFlag();
          updateHealth(false);
        }
      } catch {
        // ignore REST fallback errors
      } finally {
        cryptoRestInFlight = false;
      }
    };

    const connectBinanceWs = (forceReconnect = false) => {
      if (cancelled || cryptoHoldings.length === 0) return;

      if (ws) {
        if (!forceReconnect && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
          return;
        }
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          ws.close();
        } catch {
          // ignore
        }
        ws = null;
      }

      if (binanceReconnectTimer) {
        window.clearTimeout(binanceReconnectTimer);
        binanceReconnectTimer = null;
      }

      const streams = cryptoHoldings
        .flatMap((h) => [`${h.symbol.toLowerCase()}@miniTicker`, `${h.symbol.toLowerCase()}@aggTrade`])
        .join('/');

      binanceConnectStartedAt = Date.now();
      const socket = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${streams}`);
      ws = socket;

      socket.onopen = () => {
        if (cancelled || ws !== socket) return;
        binanceReconnectAttempt = 0;
        binanceStatus = 'connected';
        lastBinanceMsgAt = Date.now();
        syncConnectionFlag();
        updateHealth(true);
      };

      socket.onmessage = (ev) => {
        if (cancelled || ws !== socket) return;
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
            if (!Number.isFinite(price) || price <= 0) return;
            const open =
              d.e === '24hrMiniTicker'
                ? Number(d.o)
                : openMap.get(sym) || bufferQuotes[key]?.prevClose || price;
            if (d.e === '24hrMiniTicker' && Number.isFinite(open) && open > 0) {
              openMap.set(sym, open);
            }
            const safeOpen = Number.isFinite(open) && open > 0 ? open : price;
            const msgNow = Date.now();
            bufferQuotes[key] = {
              key,
              symbol: sym,
              categoryId: 'crypto',
              name: target.display_name,
              price,
              prevClose: safeOpen,
              change: price - safeOpen,
              changePercent: safeOpen > 0 ? ((price - safeOpen) / safeOpen) * 100 : 0,
              currency: 'USDT',
              provider: 'binance',
              updatedAt: msgNow,
              isLiveStream: true,
            };
            lastBinanceMsgAt = msgNow;
            binanceStatus = 'connected';
            binanceTicks += 1;
            dirty = true;
          }
        } catch {
          // ignore
        }
      };

      socket.onerror = () => {
        if (ws === socket) {
          try {
            socket.close();
          } catch {
            // ignore
          }
        }
      };

      socket.onclose = () => {
        if (cancelled || ws !== socket) return;
        ws = null;
        binanceStatus = 'offline';
        syncConnectionFlag();
        updateHealth(true);

        const backoff = Math.min(10_000, 1_000 * 2 ** Math.min(binanceReconnectAttempt, 4));
        binanceReconnectAttempt += 1;
        binanceReconnectTimer = window.setTimeout(() => {
          connectBinanceWs(true);
        }, backoff);

        // Immediately bridge crypto quotes via REST while WS reconnects
        void pollCryptoRestFallback();
      };
    };

    const runStockTick = async (): Promise<boolean> => {
      if (stockHoldings.length === 0) {
        syncConnectionFlag();
        updateHealth(true);
        return false;
      }
      const now = Date.now();
      if (stockInFlight) {
        if (now - stockInFlightSince > 6_000) {
          stockInFlight = false;
        } else {
          return false;
        }
      }
      stockInFlight = true;
      stockInFlightSince = now;
      lastStockAttemptAt = now;
      let hadError = false;
      try {
        const result = await cloudClient.fetchBatchStockQuotesCloud(stockHoldings);
        if (cancelled) return false;
        const entries = Object.entries(result.quotes);
        if (entries.length > 0) {
          for (const [key, quote] of entries) {
            bufferQuotes[key] = quote;
          }
          lastStockSuccessAt = Date.now();
          stockError = null;
          stockTicks += entries.length;
          applyQuotesBatch({ ...bufferQuotes });
          persistQuotes(false);
          syncConnectionFlag();
          updateHealth(false);
        } else {
          hadError = true;
          stockError = '暫無即時股價回應';
          syncConnectionFlag();
          updateHealth(false);
        }
      } catch {
        hadError = true;
        stockError = '股價連線異常，自動重試中';
      } finally {
        stockInFlight = false;
      }
      return hadError;
    };

    const scheduleStockLoop = async () => {
      if (cancelled || stockHoldings.length === 0) return;
      if (stockLoopTimer) {
        window.clearTimeout(stockLoopTimer);
        stockLoopTimer = null;
      }
      const t0 = performance.now();
      let hadError = false;
      try {
        hadError = await runStockTick();
      } catch {
        hadError = true;
      }
      if (cancelled) return;
      const elapsed = performance.now() - t0;
      const delay = document.hidden
        ? 1_500
        : hadError
          ? 1_000
          : Math.max(20, 200 - elapsed);
      stockLoopTimer = window.setTimeout(scheduleStockLoop, delay);
    };

    if (stockHoldings.length > 0) {
      scheduleStockLoop();
    }

    if (cryptoHoldings.length > 0) {
      void pollCryptoRestFallback();
      connectBinanceWs(false);
      tickTimer = window.setInterval(() => {
        if (dirty) {
          dirty = false;
          applyQuotesBatch({ ...bufferQuotes });
          persistQuotes(false);
          syncConnectionFlag();
          updateHealth(false);
        }
      }, 200);
    } else {
      syncConnectionFlag();
      updateHealth(true);
    }

    // 4-second watchdog: detects stale/hung WS or stalled stock polling after idle/sleep
    const watchdogTimer = window.setInterval(() => {
      if (cancelled) return;
      const now = Date.now();

      if (cryptoHoldings.length > 0) {
        const staleMsg = lastBinanceMsgAt > 0 && now - lastBinanceMsgAt > 8_000;
        const connectStuck =
          lastBinanceMsgAt === 0 && binanceConnectStartedAt > 0 && now - binanceConnectStartedAt > 8_000;
        const socketClosed = !ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING;

        if (socketClosed || staleMsg || connectStuck) {
          void pollCryptoRestFallback();
          if (!binanceReconnectTimer || staleMsg || connectStuck) {
            connectBinanceWs(true);
          }
        }
      }

      if (stockHoldings.length > 0) {
        const stockStuck = stockInFlight && now - stockInFlightSince > 6_500;
        const loopDead =
          !document.hidden && lastStockAttemptAt > 0 && now - lastStockAttemptAt > 6_500;
        if (stockStuck || loopDead) {
          stockInFlight = false;
          if (stockLoopTimer) {
            window.clearTimeout(stockLoopTimer);
            stockLoopTimer = null;
          }
          void scheduleStockLoop();
        }
      }

      syncConnectionFlag();
      updateHealth(false);
    }, 4_000);

    const handleResumeSync = () => {
      if (document.hidden || cancelled) return;

      if (cryptoHoldings.length > 0) {
        const now = Date.now();
        const needsWs =
          !ws || ws.readyState !== WebSocket.OPEN || (lastBinanceMsgAt > 0 && now - lastBinanceMsgAt > 5_000);
        if (needsWs) {
          binanceReconnectAttempt = 0;
          connectBinanceWs(true);
        }
        void pollCryptoRestFallback();
      }

      if (stockHoldings.length > 0) {
        const now = Date.now();
        if (stockInFlight && now - stockInFlightSince > 4_000) {
          stockInFlight = false;
        }
        if (stockLoopTimer) {
          window.clearTimeout(stockLoopTimer);
          stockLoopTimer = null;
        }
        void scheduleStockLoop();
      }

      refreshFx();
    };

    const handleBeforeUnload = () => {
      persistQuotes(true);
    };

    window.addEventListener('focus', handleResumeSync);
    window.addEventListener('online', handleResumeSync);
    window.addEventListener('pageshow', handleResumeSync);
    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      cancelled = true;
      if (stockLoopTimer) window.clearTimeout(stockLoopTimer);
      if (binanceReconnectTimer) window.clearTimeout(binanceReconnectTimer);
      if (tickTimer) window.clearInterval(tickTimer);
      window.clearInterval(watchdogTimer);
      window.clearInterval(fxTimer);
      window.clearInterval(sparkTimer);
      window.removeEventListener('focus', handleResumeSync);
      window.removeEventListener('online', handleResumeSync);
      window.removeEventListener('pageshow', handleResumeSync);
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      persistQuotes(true);
      try {
        if (ws) {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          ws.close();
        }
      } catch {
        // ignore
      }
    };
  }, [runtimeMode, allHoldingsSig]);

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
