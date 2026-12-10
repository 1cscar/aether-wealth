import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MASK_AMOUNT, MASK_SHORT, usePrivacy } from '../../contexts/PrivacyContext';
import {
  ColorScheme,
  CurrencyCode,
  EnrichedHolding,
  HistoricalPoint,
  HistoryRange,
  PortfolioHistoryPoint,
  RuntimeMode,
  ThemeMode,
  Transaction,
} from '../../types';
import { cloudClient } from '../../sync/cloudClient';
import { formatMoney, formatPercent } from '../../utils/format';
import {
  buildHoldingPositionResolver,
  getMatchingTradeTxs,
  getTodayDateStr,
} from '../../utils/portfolioTimeline';
import { getChartTheme, getMarketColors, getNumFontFamily } from '../../utils/theme';
import { SPRING_SNAPPY, SpotlightCard } from '../Motion/MotionPrimitives';

interface PortfolioChartProps {
  currency: CurrencyCode;
  theme: ThemeMode;
  colorScheme: ColorScheme;
  runtimeMode: RuntimeMode;
  holdings: EnrichedHolding[];
  transactions: Transaction[];
  fxRate: number;
  liveNetWorth: number;
  liveCost: number;
}

const RANGES: Array<{ id: HistoryRange; label: string }> = [
  { id: '1D', label: '1D' },
  { id: '1W', label: '1W' },
  { id: '1M', label: '1M' },
  { id: '3M', label: '3M' },
  { id: '1Y', label: '1Y' },
  { id: 'ALL', label: 'ALL' },
];

function toDateKey(ts: number, range: HistoryRange): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  if (range === 'ALL') return `${y}-${m}`;
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getRangeCutoffKey(range: HistoryRange): string {
  if (range === 'ALL') return '0000-00';
  const daysMap: Record<Exclude<HistoryRange, 'ALL'>, number> = {
    '1D': 2,
    '1W': 10,
    '1M': 35,
    '3M': 95,
    '1Y': 370,
  };
  const d = new Date(Date.now() - daysMap[range] * 86400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatKeyLabel(key: string, ts: number, range: HistoryRange): string {
  if (range === '1D') {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (range === 'ALL') {
    return key.replace('-', '/');
  }
  const parts = key.split('-');
  return `${parts[1]}/${parts[2]}`;
}

export const PortfolioChart: React.FC<PortfolioChartProps> = ({
  currency,
  theme,
  colorScheme,
  runtimeMode,
  holdings,
  transactions,
  fxRate,
  liveNetWorth,
  liveCost,
}) => {
  const [range, setRange] = useState<HistoryRange>('1M');
  const [rawHistories, setRawHistories] = useState<Record<string, HistoricalPoint[]>>({});
  const [serverPoints, setServerPoints] = useState<PortfolioHistoryPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const { hideAmounts } = usePrivacy();
  const ct = getChartTheme(theme);
  const mc = getMarketColors(theme, colorScheme);
  const numFont = getNumFontFamily();

  const symbolSignature = useMemo(
    () =>
      holdings
        .filter((h) => h.category_id !== 'cash')
        .map((h) => `${h.category_id}:${h.symbol}`)
        .sort()
        .join(','),
    [holdings],
  );

  // Fetch raw market price histories ONLY when range or symbol list changes (edits recalculate synchronously in 0ms)
  useEffect(() => {
    let cancelled = false;
    if (runtimeMode === 'cloud') {
      const tradable = holdings.filter((h) => h.category_id !== 'cash');
      if (tradable.length === 0) {
        setRawHistories({});
        setLoading(false);
        return;
      }
      setLoading(true);
      Promise.all(
        tradable.map(async (h) => ({
          quoteKey: h.quoteKey,
          pts: await cloudClient.fetchAssetHistoryCloud(h.symbol, h.category_id, range),
        })),
      )
        .then((items) => {
          if (cancelled) return;
          const map: Record<string, HistoricalPoint[]> = {};
          for (const item of items) {
            map[item.quoteKey] = item.pts;
          }
          setRawHistories(map);
          setLoading(false);
        })
        .catch(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    if (runtimeMode !== 'server') return;
    setLoading(true);
    fetch(`/api/portfolio/history?range=${range}&currency=${currency}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) {
          setServerPoints(d.points || []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range, symbolSignature, runtimeMode, currency]);

  const displayPoints = useMemo(() => {
    if (runtimeMode !== 'cloud') {
      if (serverPoints.length === 0) return [];
      const copy = [...serverPoints];
      copy[copy.length - 1] = {
        ...copy[copy.length - 1],
        value: Math.round(liveNetWorth * 100) / 100,
        cost: Math.round(liveCost * 100) / 100,
      };
      return copy;
    }

    if (holdings.length === 0) return [];

    const toDisplayVal = (amt: number, quoteCurrency: CurrencyCode) => {
      const normQuote = quoteCurrency === 'USDT' ? 'USD' : quoteCurrency;
      if (currency === normQuote) return amt;
      return currency === 'TWD' ? amt * fxRate : amt / fxRate;
    };

    const todayKey = getTodayDateStr();
    const costRounded = Math.round(liveCost * 100) / 100;
    const netRounded = Math.round(liveNetWorth * 100) / 100;

    const resolvers = holdings.map((h) => ({
      holding: h,
      resolveAt: buildHoldingPositionResolver(h, transactions),
      pts: rawHistories[h.quoteKey] || [],
    }));

    const totalRealizedNow = resolvers.reduce(
      (s, r) => s + toDisplayVal(r.resolveAt(todayKey).realizedPnlNative, r.holding.quote_currency),
      0,
    );
    const realizedNowRounded = Math.round(totalRealizedNow * 100) / 100;

    const anyHistory = resolvers.some((r) => r.pts.length > 0);
    if (!anyHistory) {
      const now = Date.now();
      const prevTotal = holdings.reduce((sum, h) => {
        const px =
          h.category_id === 'cash' ? (h.manual_price ?? 1) : (h.prevClose || h.livePrice);
        return sum + toDisplayVal(h.quantity * px, h.quote_currency);
      }, 0);
      return [
        {
          time: now - 3600_000,
          label: '稍早',
          value: Math.round(prevTotal * 100) / 100,
          cost: costRounded,
          realizedPnl: realizedNowRounded,
        },
        {
          time: now,
          label: '現在',
          value: netRounded,
          cost: costRounded,
          realizedPnl: realizedNowRounded,
        },
      ];
    }

    if (range === '1D') {
      const bucketSet = new Set<number>();
      const perHoldingSeries = resolvers.map(({ holding, pts }) => {
        const sorted = [...pts].sort((a, b) => a.time - b.time);
        const byBucket = new Map<number, number>();
        for (const p of sorted) {
          const b = Math.floor(p.time / 900_000) * 900_000;
          byBucket.set(b, p.close);
          bucketSet.add(b);
        }
        return {
          holding,
          bucketEntries: Array.from(byBucket.entries()).sort((a, b) => a[0] - b[0]),
        };
      });

      const sortedBuckets = Array.from(bucketSet).sort((a, b) => a - b);
      const curve: PortfolioHistoryPoint[] = [];

      if (sortedBuckets.length > 0) {
        const prevCloseNetWorth = holdings.reduce((sum, h) => {
          const px =
            h.category_id === 'cash'
              ? (h.manual_price ?? 1)
              : h.prevClose > 0
                ? h.prevClose
                : h.livePrice;
          return sum + toDisplayVal(h.quantity * px, h.quote_currency);
        }, 0);
        curve.push({
          time: sortedBuckets[0] - 900_000,
          label: '昨收',
          value: Math.round(prevCloseNetWorth * 100) / 100,
          cost: costRounded,
          realizedPnl: realizedNowRounded,
        });
      }

      for (const b of sortedBuckets) {
        let totalVal = 0;
        for (const { holding, bucketEntries } of perHoldingSeries) {
          if (holding.category_id === 'cash') {
            totalVal += toDisplayVal(
              holding.quantity * (holding.manual_price ?? 1),
              holding.quote_currency,
            );
            continue;
          }
          let chosen =
            holding.prevClose > 0
              ? holding.prevClose
              : bucketEntries[0]?.[1] ?? holding.livePrice;
          for (let i = 0; i < bucketEntries.length; i += 1) {
            if (bucketEntries[i][0] <= b) chosen = bucketEntries[i][1];
            else break;
          }
          totalVal += toDisplayVal(holding.quantity * chosen, holding.quote_currency);
        }
        curve.push({
          time: b,
          label: formatKeyLabel('', b, '1D'),
          value: Math.round(totalVal * 100) / 100,
          cost: costRounded,
          realizedPnl: realizedNowRounded,
        });
      }

      if (curve.length > 0) {
        curve[curve.length - 1] = {
          ...curve[curve.length - 1],
          label: '即時',
          value: netRounded,
          cost: costRounded,
          realizedPnl: realizedNowRounded,
        };
      }
      return curve;
    }

    // Multi-day ranges (1W, 1M, 3M, 1Y, ALL): combine market price history with exact date-stepped positions
    const dateToTs = new Map<string, number>();
    const cutoffKey = getRangeCutoffKey(range);
    const todayMonthKey = toDateKey(Date.now(), 'ALL');

    const perHoldingDates = resolvers.map(({ holding, resolveAt, pts }) => {
      const sorted = [...pts].sort((a, b) => a.time - b.time);
      const map = new Map<string, number>();
      for (const p of sorted) {
        const key = toDateKey(p.time, range);
        map.set(key, p.close);
        const existingTs = dateToTs.get(key) ?? 0;
        if (p.time > existingTs) dateToTs.set(key, p.time);
      }

      // Include trade dates within the visible range so quantity/date edits show crisp transitions
      for (const tx of getMatchingTradeTxs(holding, transactions)) {
        if (!tx.tx_date) continue;
        const txKey = range === 'ALL' ? tx.tx_date.slice(0, 7) : tx.tx_date;
        const cmpCutoff = range === 'ALL' ? '0000-00' : cutoffKey;
        if (txKey >= cmpCutoff && tx.tx_date <= todayKey && !dateToTs.has(txKey)) {
          dateToTs.set(txKey, new Date(`${tx.tx_date}T12:00:00`).getTime());
        }
      }
      if (holding.last_tx_date) {
        const lKey = range === 'ALL' ? holding.last_tx_date.slice(0, 7) : holding.last_tx_date;
        const cmpCutoff = range === 'ALL' ? '0000-00' : cutoffKey;
        if (lKey >= cmpCutoff && holding.last_tx_date <= todayKey && !dateToTs.has(lKey)) {
          dateToTs.set(lKey, new Date(`${holding.last_tx_date}T12:00:00`).getTime());
        }
      }

      return {
        holding,
        resolveAt,
        ordered: Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0])),
      };
    });

    const todayBucketKey = range === 'ALL' ? todayMonthKey : todayKey;
    if (!dateToTs.has(todayBucketKey)) {
      dateToTs.set(todayBucketKey, Date.now());
    }

    let allKeys = Array.from(dateToTs.keys()).sort();
    if (range === '1W' && allKeys.length > 9) allKeys = allKeys.slice(-9);
    else if (range === '1M' && allKeys.length > 30) allKeys = allKeys.slice(-30);
    else if (range === '3M' && allKeys.length > 75) allKeys = allKeys.slice(-75);

    const curve: PortfolioHistoryPoint[] = allKeys.map((key) => {
      const evalDateKey =
        range === 'ALL'
          ? key === todayMonthKey
            ? todayKey
            : `${key}-31`
          : key;

      let totalVal = 0;
      let totalCostAtDate = 0;
      let totalRealizedAtDate = 0;

      for (const { holding, resolveAt, ordered } of perHoldingDates) {
        const snap = resolveAt(evalDateKey);
        totalRealizedAtDate += toDisplayVal(snap.realizedPnlNative, holding.quote_currency);
        if (snap.quantity <= 0) continue;

        totalCostAtDate += toDisplayVal(snap.costNative, holding.quote_currency);

        if (holding.category_id === 'cash') {
          totalVal += toDisplayVal(
            snap.quantity * (holding.manual_price ?? 1),
            holding.quote_currency,
          );
          continue;
        }

        let chosen =
          ordered.length > 0
            ? ordered[0][1]
            : (holding.manual_price ?? holding.livePrice ?? holding.avg_cost);
        for (let i = 0; i < ordered.length; i += 1) {
          if (ordered[i][0] <= key) chosen = ordered[i][1];
          else break;
        }
        totalVal += toDisplayVal(snap.quantity * chosen, holding.quote_currency);
      }

      const ts = dateToTs.get(key) || Date.now();
      return {
        time: ts,
        label: formatKeyLabel(key, ts, range),
        value: Math.round(totalVal * 100) / 100,
        cost: Math.round(totalCostAtDate * 100) / 100,
        realizedPnl: Math.round(totalRealizedAtDate * 100) / 100,
      };
    });

    if (curve.length > 0) {
      curve[curve.length - 1] = {
        ...curve[curve.length - 1],
        value: netRounded,
        cost: costRounded,
        realizedPnl: realizedNowRounded,
      };
    }
    return curve;
  }, [rawHistories, serverPoints, holdings, transactions, range, currency, fxRate, liveNetWorth, liveCost, runtimeMode]);

  const totalPnlAt = (pt: PortfolioHistoryPoint) =>
    pt.value - pt.cost + (pt.realizedPnl || 0);

  const firstPt = displayPoints[0];
  const lastPt = displayPoints[displayPoints.length - 1];

  const rangeDelta = useMemo(() => {
    if (!firstPt || !lastPt) return liveNetWorth - liveCost;
    if (range === 'ALL') return totalPnlAt(lastPt);
    return totalPnlAt(lastPt) - totalPnlAt(firstPt);
  }, [firstPt, lastPt, range, liveNetWorth, liveCost]);

  const rangePct = useMemo(() => {
    if (!firstPt || !lastPt) return liveCost > 0 ? ((liveNetWorth - liveCost) / liveCost) * 100 : 0;
    const base =
      range === 'ALL'
        ? lastPt.cost > 0
          ? lastPt.cost
          : Math.max(firstPt.cost, 0)
        : firstPt.value > 0
          ? firstPt.value
          : lastPt.cost;
    return base > 0 ? (rangeDelta / base) * 100 : 0;
  }, [firstPt, lastPt, range, rangeDelta, liveNetWorth, liveCost]);

  const isRangeUp = rangeDelta >= 0;
  const lineColor = isRangeUp ? mc.up : mc.down;

  const rawMin = displayPoints.length
    ? Math.min(...displayPoints.map((p) => Math.min(p.value, p.cost)))
    : 0;
  const rawMax = displayPoints.length
    ? Math.max(...displayPoints.map((p) => Math.max(p.value, p.cost)))
    : 100;
  const minVal = rawMin === rawMax ? Math.max(0, rawMin * 0.96 - 1) : rawMin * 0.985;
  const maxVal = rawMin === rawMax ? rawMax * 1.04 + 1 : rawMax * 1.015;

  return (
    <SpotlightCard className="p-5 md:p-6 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 md:mb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[15px] font-medium text-ink tracking-[-0.01em]">
              投組淨值歷史走勢
            </h2>
            {displayPoints.length > 0 && (
              <span
                className="px-2.5 py-0.5 rounded-full text-[12px] font-mono-num font-medium"
                style={{
                  color: isRangeUp ? 'var(--market-up)' : 'var(--market-down)',
                  backgroundColor: isRangeUp ? 'var(--market-up-bg)' : 'var(--market-down-bg)',
                }}
              >
                {range === 'ALL' ? 'All Time' : range}{' '}
                {hideAmounts
                  ? MASK_AMOUNT
                  : formatMoney(rangeDelta, currency, { showSign: true })}{' '}
                ({formatPercent(rangePct)})
              </span>
            )}
          </div>
          <p className="text-[12px] text-ink-subtle mt-1">
            實線為依交易日期計算之歷史市值，虛線為對應日期投入成本基準
          </p>
        </div>

        <div className="flex items-center p-0.5 rounded-full bg-canvas border border-hairline">
          {RANGES.map((r) => {
            const active = range === r.id;
            return (
              <motion.button
                key={r.id}
                whileTap={{ scale: 0.94 }}
                transition={SPRING_SNAPPY}
                onClick={() => setRange(r.id)}
                className={`relative px-2.5 md:px-3 py-1 rounded-full text-[11.5px] md:text-[12px] font-mono-num transition-colors cursor-pointer ${
                  active ? 'text-ink font-medium' : 'text-ink-subtle hover:text-ink-muted'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="chart-range-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-full bg-surface-3 border border-hairline-strong"
                  />
                )}
                <span className="relative z-10">{r.label}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <div className="h-[240px] md:h-[290px] w-full">
        {loading && displayPoints.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[13px] text-ink-subtle">
            正在整合歷史報價走勢...
          </div>
        ) : displayPoints.length === 0 ? (
          <div className="h-full flex items-center justify-center text-[13px] text-ink-subtle">
            新增持倉後將自動顯示資產走勢圖
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={displayPoints} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="netWorthRangeGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={lineColor} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={lineColor} stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={ct.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                stroke={ct.axisTick}
                tick={{ fill: ct.axisTick, fontSize: 11, fontFamily: numFont }}
                tickLine={false}
                axisLine={false}
                minTickGap={28}
              />
              <YAxis
                domain={[minVal, maxVal]}
                stroke={ct.axisTick}
                tick={{ fill: ct.axisTick, fontSize: 11, fontFamily: numFont }}
                tickLine={false}
                axisLine={false}
                width={68}
                tickFormatter={(v) =>
                  hideAmounts
                    ? MASK_SHORT
                    : formatMoney(Number(v), currency, { compact: true, decimals: 0 })
                }
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0]?.payload as PortfolioHistoryPoint | undefined;
                  if (!pt) return null;
                  const vsCost = pt.value - pt.cost;
                  const vsCostPct = pt.cost > 0 ? (vsCost / pt.cost) * 100 : 0;
                  const upCost = vsCost >= 0;
                  const realized = pt.realizedPnl || 0;
                  return (
                    <div
                      style={{
                        backgroundColor: ct.tooltipBg,
                        border: `1px solid ${ct.tooltipBorder}`,
                        borderRadius: '10px',
                        fontSize: '12px',
                        color: ct.tooltipText,
                        fontFamily: numFont,
                        padding: '10px 12px',
                      }}
                    >
                      <div
                        style={{
                          color: ct.tooltipLabel,
                          fontWeight: 600,
                          marginBottom: 6,
                        }}
                      >
                        {label}
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-ink-muted">投組市值</span>
                          <span className="font-medium text-ink">
                            {hideAmounts ? MASK_AMOUNT : formatMoney(pt.value, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-ink-muted">當日投入成本</span>
                          <span className="text-ink">
                            {hideAmounts ? MASK_AMOUNT : formatMoney(pt.cost, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 pt-1 border-t border-hairline">
                          <span className="text-ink-muted">未實現損益</span>
                          <span
                            className="font-medium"
                            style={{ color: upCost ? 'var(--market-up)' : 'var(--market-down)' }}
                          >
                            {hideAmounts
                              ? MASK_AMOUNT
                              : formatMoney(vsCost, currency, { showSign: true })}{' '}
                            ({formatPercent(vsCostPct)})
                          </span>
                        </div>
                        {Math.abs(realized) > 0.01 && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-ink-subtle">累計已實現損益</span>
                            <span
                              className="font-medium"
                              style={{
                                color: realized >= 0 ? 'var(--market-up)' : 'var(--market-down)',
                              }}
                            >
                              {hideAmounts
                                ? MASK_AMOUNT
                                : formatMoney(realized, currency, { showSign: true })}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="stepAfter"
                dataKey="cost"
                stroke={ct.refLine}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                fill="none"
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={lineColor}
                strokeWidth={2}
                fill="url(#netWorthRangeGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </SpotlightCard>
  );
};
