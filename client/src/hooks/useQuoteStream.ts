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

  // Cloud Standalone mode (GitHub Pages / Computer turned off):
  // Load cached TW/US quotes from synced vault + connect live Binance WS directly!
  const cryptoKeySig = holdings
    .filter((h) => h.category_id === 'crypto')
    .map((h) => h.symbol.toUpperCase())
    .sort()
    .join(',');

  useEffect(() => {
    if (runtimeMode !== 'cloud') return;

    const cloudState = cloudClient.getReadState();
    const bufferQuotes: Record<string, LiveQuote> = { ...cloudState.quoteCache };
    setFxRate(cloudState.fxRate);
    applyQuotesBatch({ ...bufferQuotes });

    cloudClient.fetchPublicFxRate().then((r) => {
      if (r) setFxRate(r);
    });

    const cryptoHoldings = holdings.filter((h) => h.category_id === 'crypto');
    if (cryptoHoldings.length === 0) {
      setWsConnected(false);
      return;
    }

    const streams = cryptoHoldings
      .flatMap((h) => [`${h.symbol.toLowerCase()}@miniTicker`, `${h.symbol.toLowerCase()}@aggTrade`])
      .join('/');

    const ws = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${streams}`);
    const openMap = new Map<string, number>();
    let dirty = false;

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as { data?: Record<string, unknown> };
        const d = parsed.data;
        if (!d || typeof d.s !== 'string') return;
        const sym = d.s.toUpperCase();
        const key = makeQuoteKey('crypto', sym);
        const target = cryptoHoldings.find((h) => h.symbol.toUpperCase() === sym);
        if (!target) return;

        if (d.e === '24hrMiniTicker') {
          const price = Number(d.c);
          const open = Number(d.o);
          openMap.set(sym, open);
          bufferQuotes[key] = {
            key,
            symbol: sym,
            categoryId: 'crypto',
            name: target.display_name,
            price,
            prevClose: open,
            change: price - open,
            changePercent: open > 0 ? ((price - open) / open) * 100 : 0,
            currency: 'USD',
            provider: 'binance',
            updatedAt: Date.now(),
            isLiveStream: true,
          };
          dirty = true;
        } else if (d.e === 'aggTrade') {
          const price = Number(d.p);
          const open = openMap.get(sym) || bufferQuotes[key]?.prevClose || price;
          bufferQuotes[key] = {
            key,
            symbol: sym,
            categoryId: 'crypto',
            name: target.display_name,
            price,
            prevClose: open,
            change: price - open,
            changePercent: open > 0 ? ((price - open) / open) * 100 : 0,
            currency: 'USD',
            provider: 'binance',
            updatedAt: Date.now(),
            isLiveStream: true,
          };
          dirty = true;
        }
      } catch {
        // ignore
      }
    };

    const tickTimer = window.setInterval(() => {
      if (dirty) {
        dirty = false;
        applyQuotesBatch({ ...bufferQuotes });
      }
    }, 200);

    setProviderHealth([
      {
        provider: 'binance',
        label: 'Binance WebSocket (直連)',
        status: 'connected',
        mode: 'Cloud Direct WS 200ms',
        lastUpdateAt: Date.now(),
        lastError: null,
        subscribedCount: cryptoHoldings.length,
        ticksPerMinute: 300,
      },
      {
        provider: 'twse',
        label: '台股／美股雲端快照',
        status: 'polling',
        mode: '由電腦版同步最新報價快照',
        lastUpdateAt: cloudState.quoteCache ? Date.now() : null,
        lastError: null,
        subscribedCount: holdings.filter((h) => h.category_id === 'tw_stock' || h.category_id === 'us_stock').length,
        ticksPerMinute: 0,
      },
    ]);

    return () => {
      window.clearInterval(tickTimer);
      ws.close();
    };
  }, [runtimeMode, cryptoKeySig]);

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
