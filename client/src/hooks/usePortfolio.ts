import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cloudClient } from '../sync/cloudClient';
import {
  AccountStatus,
  AppSettings,
  AssetCategory,
  CurrencyCode,
  EnrichedHolding,
  Holding,
  LiveQuote,
  PortfolioSummary,
  RuntimeMode,
  Transaction,
} from '../types';
import { makeQuoteKey } from '../utils/format';

export function usePortfolio(
  runtimeMode: RuntimeMode,
  setRuntimeMode: (mode: RuntimeMode) => void,
  quotes: Record<string, LiveQuote>,
  sparklines: Record<string, number[]>,
  fxRate: number,
) {
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [categories, setCategories] = useState<AssetCategory[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    display_currency: 'TWD',
    color_scheme: 'us',
    refresh_interval_ms: 200,
    theme: 'black',
  });
  const [accountStatus, setAccountStatus] = useState<AccountStatus>({
    loggedIn: false,
    provider: null,
    username: '',
    name: '',
    avatarUrl: '',
    gistId: '',
    credentialPath: '',
    syncing: false,
    lastSyncedAt: null,
    lastError: null,
    lastStats: null,
  });
  const [loading, setLoading] = useState(true);
  const lastServerSyncRef = useRef<number | null>(null);

  const loadFromCloud = useCallback(() => {
    const state = cloudClient.getReadState();
    setHoldings(state.holdings);
    setCategories(state.categories);
    setTransactions(state.transactions);
    setSettings(state.settings);
    setAccountStatus(cloudClient.getAccountStatus());
  }, []);

  const refreshAll = useCallback(async (modeOverride?: RuntimeMode) => {
    const activeMode = modeOverride || runtimeMode;
    if (activeMode === 'cloud') {
        loadFromCloud();
        if (cloudClient.getAccountStatus().loggedIn) {
          cloudClient
            .syncNow()
            .then((st) => {
              setAccountStatus(st);
              loadFromCloud();
            })
            .catch(() => {});
        }
        setLoading(false);
        return;
      }

    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1600);
      const healthRes = await fetch('/health', { signal: controller.signal });
      window.clearTimeout(timer);

      if (!healthRes.ok) throw new Error('No local backend');
      const ct = healthRes.headers.get('content-type') || '';
      if (!ct.includes('application/json')) throw new Error('Static host');

      setRuntimeMode('server');

      const [hRes, cRes, tRes, sRes, aRes] = await Promise.all([
        fetch('/api/holdings'),
        fetch('/api/categories'),
        fetch('/api/transactions'),
        fetch('/api/settings'),
        fetch('/api/account/status'),
      ]);
      const [hData, cData, tData, sData, aData] = await Promise.all([
        hRes.json(),
        cRes.json(),
        tRes.json(),
        sRes.json(),
        aRes.json(),
      ]);
      setHoldings(hData.holdings || []);
      setCategories(cData.categories || []);
      setTransactions(tData.transactions || []);
      if (sData.settings) {
        setSettings({
          ...sData.settings,
          display_currency: 'TWD',
        });
      }
      if (aData) {
        setAccountStatus(aData);
        lastServerSyncRef.current = aData.lastSyncedAt ?? 0;
      }
    } catch {
      setRuntimeMode('cloud');
      loadFromCloud();
      if (cloudClient.getAccountStatus().loggedIn) {
        cloudClient
          .syncNow()
          .then(() => loadFromCloud())
          .catch(() => {});
      }
    } finally {
      setLoading(false);
    }
  }, [runtimeMode, setRuntimeMode, loadFromCloud]);

  useEffect(() => {
    refreshAll('cloud');
  }, []);

  // Poll account status lightly while logged in (server) & refresh when remote sync lands
  useEffect(() => {
    if (runtimeMode !== 'server') return;
    const t = window.setInterval(() => {
      fetch('/api/account/status')
        .then((r) => r.json())
        .then((d: AccountStatus) => {
          setAccountStatus(d);
          const nextTs = d.lastSyncedAt ?? 0;
          if (lastServerSyncRef.current !== null && nextTs > lastServerSyncRef.current) {
            lastServerSyncRef.current = nextTs;
            refreshAll('server');
          } else if (lastServerSyncRef.current === null) {
            lastServerSyncRef.current = nextTs;
          }
        })
        .catch(() => {});
    }, 15_000);
    return () => window.clearInterval(t);
  }, [runtimeMode, refreshAll]);

  // Auto-sync in cloud mode periodically and on tab focus/visibility
  useEffect(() => {
    if (runtimeMode !== 'cloud') return;
    const syncIfLinked = () => {
      if (cloudClient.getAccountStatus().loggedIn) {
        cloudClient
          .syncNow()
          .then((st) => {
            setAccountStatus(st);
            loadFromCloud();
          })
          .catch(() => {});
      }
    };
    const interval = window.setInterval(syncIfLinked, 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncIfLinked();
    };
    window.addEventListener('focus', syncIfLinked);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncIfLinked);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [runtimeMode, loadFromCloud]);

  useEffect(() => {
    document.documentElement.setAttribute('data-color-scheme', settings.color_scheme);
  }, [settings.color_scheme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'light' ? '#ffffff' : '#000000');
    }
  }, [settings.theme]);

  const toDisplay = useCallback(
    (amount: number, fromCurrency: CurrencyCode, displayCurrency: CurrencyCode = settings.display_currency) => {
      const fromNorm = fromCurrency === 'USDT' ? 'USD' : fromCurrency;
      const toNorm = displayCurrency === 'USDT' ? 'USD' : displayCurrency;
      if (fromNorm === toNorm) return amount;
      return toNorm === 'TWD' ? amount * fxRate : amount / fxRate;
    },
    [fxRate, settings.display_currency],
  );

  const enrichedHoldings: EnrichedHolding[] = useMemo(() => {
    const catMap = new Map(categories.map((c) => [c.id, c]));

    const prelim = holdings.map((h) => {
      const key = makeQuoteKey(h.category_id, h.symbol);
      const q = quotes[key];
      const cat = catMap.get(h.category_id);

      const livePrice = q?.price ?? h.manual_price ?? h.avg_cost;
      const prevClose = q?.prevClose ?? livePrice;
      const dayChangePercent = q?.changePercent ?? 0;

      const marketValueNative = h.quantity * livePrice;
      const costBasisNative = h.quantity * h.avg_cost;

      const marketValueDisplay = toDisplay(marketValueNative, h.quote_currency);
      const costBasisDisplay = toDisplay(costBasisNative, h.quote_currency);
      const dayUnitChange =
        q && Number.isFinite(q.change) ? q.change : livePrice - prevClose;
      const dayChangeDisplay = toDisplay(h.quantity * dayUnitChange, h.quote_currency);

      const unrealizedPnlDisplay = marketValueDisplay - costBasisDisplay;
      const unrealizedPnlPercent =
        costBasisDisplay > 0 ? (unrealizedPnlDisplay / costBasisDisplay) * 100 : 0;

      const baseSpark = sparklines[key] || [];
      const liveSpark =
        baseSpark.length >= 2 && Number.isFinite(livePrice) && livePrice > 0
          ? [...baseSpark.slice(0, -1), livePrice]
          : baseSpark;

      return {
        ...h,
        quoteKey: key,
        categoryName: cat?.name || h.category_id,
        categoryColor: cat?.color || '#3264ff',
        livePrice,
        prevClose,
        dayChangePercent,
        dayChangeDisplay,
        marketValueNative,
        costBasisNative,
        marketValueDisplay,
        costBasisDisplay,
        unrealizedPnlDisplay,
        unrealizedPnlPercent,
        weightPercent: 0,
        provider: q?.provider || cat?.quote_provider || 'manual',
        quoteUpdatedAt: q?.updatedAt ?? null,
        isLiveStream: q?.isLiveStream ?? false,
        sparkline: liveSpark,
      };
    });

    const totalVal = prelim.reduce((s, x) => s + x.marketValueDisplay, 0);
    return prelim
      .map((item) => ({
        ...item,
        weightPercent: totalVal > 0 ? (item.marketValueDisplay / totalVal) * 100 : 0,
      }))
      .sort((a, b) => b.marketValueDisplay - a.marketValueDisplay);
  }, [holdings, categories, quotes, sparklines, toDisplay]);

  const summary: PortfolioSummary = useMemo(() => {
    const totalNetWorth = enrichedHoldings.reduce((s, h) => s + h.marketValueDisplay, 0);
    const totalCost = enrichedHoldings.reduce((s, h) => s + h.costBasisDisplay, 0);
    const totalUnrealizedPnl = totalNetWorth - totalCost;
    const totalUnrealizedPercent = totalCost > 0 ? (totalUnrealizedPnl / totalCost) * 100 : 0;
    const totalDayPnl = enrichedHoldings.reduce((s, h) => s + h.dayChangeDisplay, 0);
    const prevWorth = totalNetWorth - totalDayPnl;
    const totalDayPercent = prevWorth > 0 ? (totalDayPnl / prevWorth) * 100 : 0;

    const byCategory = new Map<
      string,
      { id: string; name: string; color: string; value: number; cost: number; pnl: number; count: number }
    >();

    for (const cat of categories) {
      byCategory.set(cat.id, {
        id: cat.id,
        name: cat.name,
        color: cat.color,
        value: 0,
        cost: 0,
        pnl: 0,
        count: 0,
      });
    }

    for (const h of enrichedHoldings) {
      const entry = byCategory.get(h.category_id) || {
        id: h.category_id,
        name: h.categoryName,
        color: h.categoryColor,
        value: 0,
        cost: 0,
        pnl: 0,
        count: 0,
      };
      entry.value += h.marketValueDisplay;
      entry.cost += h.costBasisDisplay;
      entry.pnl += h.unrealizedPnlDisplay;
      entry.count += 1;
      byCategory.set(h.category_id, entry);
    }

    const categoryBreakdown = Array.from(byCategory.values())
      .filter((c) => c.count > 0 || c.value > 0)
      .map((c) => ({
        ...c,
        weight: totalNetWorth > 0 ? (c.value / totalNetWorth) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value);

    return {
      totalNetWorth,
      totalCost,
      totalUnrealizedPnl,
      totalUnrealizedPercent,
      totalDayPnl,
      totalDayPercent,
      categoryBreakdown,
    };
  }, [enrichedHoldings, categories]);

  const scheduleCloudSyncIfLogged = () => {
    if (cloudClient.getAccountStatus().loggedIn) {
      cloudClient.syncNow().then(loadFromCloud).catch(() => {});
    }
  };

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    if (runtimeMode === 'cloud') {
      cloudClient.updateSettings(patch);
      scheduleCloudSyncIfLogged();
      return;
    }
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (data.settings) setSettings(data.settings);
  }, [runtimeMode, loadFromCloud]);

  const addHolding = useCallback(
    async (payload: {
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
    }) => {
      if (runtimeMode === 'cloud') {
        cloudClient.addHolding(payload);
        loadFromCloud();
        scheduleCloudSyncIfLogged();
        return;
      }
      const res = await fetch('/api/holdings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || '新增失敗');
      }
      await refreshAll();
    },
    [runtimeMode, refreshAll, loadFromCloud],
  );

  const updateHolding = useCallback(
    async (id: number, patch: Partial<Holding> & { tx_date?: string }) => {
      if (runtimeMode === 'cloud') {
        const h = holdings.find((x) => x.id === id);
        if (h) {
          cloudClient.updateHolding(h.symbol, h.category_id, patch);
          loadFromCloud();
          scheduleCloudSyncIfLogged();
        }
        return;
      }
      const res = await fetch(`/api/holdings/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('更新失敗');
      await refreshAll();
    },
    [runtimeMode, holdings, refreshAll, loadFromCloud],
  );

  const deleteHolding = useCallback(
    async (id: number): Promise<{ syncId: string; label: string } | null> => {
      if (runtimeMode === 'cloud') {
        const h = holdings.find((x) => x.id === id);
        if (h) {
          const removed = cloudClient.deleteHolding(h.symbol, h.category_id);
          loadFromCloud();
          scheduleCloudSyncIfLogged();
          return removed;
        }
        return null;
      }
      await fetch(`/api/holdings/${id}`, { method: 'DELETE' });
      await refreshAll();
      return null;
    },
    [runtimeMode, holdings, refreshAll, loadFromCloud],
  );

  const restoreHolding = useCallback(
    async (syncId: string) => {
      if (runtimeMode === 'cloud') {
        if (cloudClient.restoreHolding(syncId)) {
          loadFromCloud();
          scheduleCloudSyncIfLogged();
        }
      }
    },
    [runtimeMode, loadFromCloud],
  );

  const addTransaction = useCallback(
    async (payload: {
      holding_id?: number | null;
      tx_type: Transaction['tx_type'];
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
    }) => {
      if (runtimeMode === 'cloud') {
        const h = payload.holding_id ? holdings.find((x) => x.id === payload.holding_id) : undefined;
        cloudClient.addTransaction({
          ...payload,
          holdingSymbol: h?.symbol,
          holdingCategoryId: h?.category_id,
        });
        loadFromCloud();
        scheduleCloudSyncIfLogged();
        return;
      }
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('新增交易失敗');
      await refreshAll();
    },
    [runtimeMode, holdings, refreshAll, loadFromCloud],
  );

  const deleteTransaction = useCallback(
    async (id: number): Promise<{ syncId: string; label: string } | null> => {
      if (runtimeMode === 'cloud') {
        const tx = transactions.find((t) => t.id === id);
        if (tx) {
          const removed = cloudClient.deleteTransaction(tx.tx_date, tx.total_amount, tx.tx_type);
          loadFromCloud();
          scheduleCloudSyncIfLogged();
          return removed;
        }
        return null;
      }
      await fetch(`/api/transactions/${id}`, { method: 'DELETE' });
      await refreshAll();
      return null;
    },
    [runtimeMode, transactions, refreshAll, loadFromCloud],
  );

  const restoreTransaction = useCallback(
    async (syncId: string) => {
      if (runtimeMode === 'cloud') {
        if (cloudClient.restoreTransaction(syncId)) {
          loadFromCloud();
          scheduleCloudSyncIfLogged();
        }
      }
    },
    [runtimeMode, loadFromCloud],
  );

  const createCategory = useCallback(
    async (payload: {
      id: string;
      name: string;
      quote_provider: 'twse' | 'yahoo' | 'binance' | 'manual';
      default_currency: CurrencyCode;
      color: string;
    }) => {
      if (runtimeMode === 'cloud') {
        cloudClient.createCategory(payload);
        loadFromCloud();
        scheduleCloudSyncIfLogged();
        return;
      }
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || '建立類別失敗');
      }
      await refreshAll();
    },
    [runtimeMode, refreshAll, loadFromCloud],
  );

  const resetDemoData = useCallback(async () => {
    if (runtimeMode === 'cloud') {
      cloudClient.resetDemoData();
      loadFromCloud();
      scheduleCloudSyncIfLogged();
      return;
    }
    await fetch('/api/reset-demo', { method: 'POST' });
    await refreshAll();
  }, [runtimeMode, refreshAll, loadFromCloud]);

  const clearAllData = useCallback(async () => {
    if (runtimeMode === 'cloud') {
      cloudClient.clearAll();
      loadFromCloud();
      scheduleCloudSyncIfLogged();
      return;
    }
    await fetch('/api/clear-all', { method: 'POST' });
    await refreshAll();
  }, [runtimeMode, refreshAll, loadFromCloud]);

  // Unified Account & Sync actions
  const loginAccount = useCallback(
    async (token: string) => {
      if (runtimeMode === 'cloud') {
        const st = await cloudClient.loginWithGithubToken(token);
        setAccountStatus(st);
        loadFromCloud();
        return st;
      }
      const res = await fetch('/api/account/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '登入失敗');
      setAccountStatus(data);
      await refreshAll();
      return data as AccountStatus;
    },
    [runtimeMode, refreshAll, loadFromCloud],
  );

  const syncAccountNow = useCallback(async () => {
    if (runtimeMode === 'cloud') {
      const st = await cloudClient.syncNow();
      setAccountStatus(st);
      loadFromCloud();
      return st;
    }
    const res = await fetch('/api/account/sync', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '同步失敗');
    setAccountStatus(data);
    await refreshAll();
    return data as AccountStatus;
  }, [runtimeMode, refreshAll, loadFromCloud]);

  const logoutAccount = useCallback(async () => {
    if (runtimeMode === 'cloud') {
      cloudClient.logout();
      setAccountStatus(cloudClient.getAccountStatus());
      return;
    }
    const res = await fetch('/api/account/logout', { method: 'POST' });
    const data = await res.json();
    setAccountStatus(data);
  }, [runtimeMode]);

  return {
    loading,
    holdings,
    enrichedHoldings,
    categories,
    transactions,
    settings,
    summary,
    accountStatus,
    toDisplay,
    refreshAll,
    updateSettings,
    addHolding,
    updateHolding,
    deleteHolding,
    restoreHolding,
    addTransaction,
    deleteTransaction,
    restoreTransaction,
    createCategory,
    resetDemoData,
    clearAllData,
    loginAccount,
    syncAccountNow,
    logoutAccount,
  };
}
