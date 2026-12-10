import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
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
} from '../../types';
import { cloudClient } from '../../sync/cloudClient';
import { formatMoney, formatPercent } from '../../utils/format';
import { getChartTheme, getMarketColors, getNumFontFamily } from '../../utils/theme';
import { SPRING_SNAPPY, SpotlightCard } from '../Motion/MotionPrimitives';

interface PortfolioChartProps {
  currency: CurrencyCode;
  theme: ThemeMode;
  colorScheme: ColorScheme;
  runtimeMode: RuntimeMode;
  holdings: EnrichedHolding[];
  fxRate: number;
  liveNetWorth: number;
  liveCost: number;
  holdingSignature: string;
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
  fxRate,
  liveNetWorth,
  liveCost,
  holdingSignature,
}) => {
  const [range, setRange] = useState<HistoryRange>('1M');
  const [points, setPoints] = useState<PortfolioHistoryPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const { hideAmounts } = usePrivacy();
  const ct = getChartTheme(theme);
  const mc = getMarketColors(theme, colorScheme);
  const numFont = getNumFontFamily();

  useEffect(() => {
    let cancelled = false;
    if (runtimeMode === 'cloud') {
      if (holdings.length === 0) {
        setPoints([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      const toDisplayVal = (amt: number, quoteCurrency: CurrencyCode) => {
        const normQuote = quoteCurrency === 'USDT' ? 'USD' : quoteCurrency;
        if (currency === normQuote) return amt;
        return currency === 'TWD' ? amt * fxRate : amt / fxRate;
      };

      Promise.all(
        holdings.map(async (h) => {
          if (h.category_id === 'cash') {
            return { holding: h, pts: [] as HistoricalPoint[] };
          }
          const pts = await cloudClient.fetchAssetHistoryCloud(h.symbol, h.category_id, range);
          return { holding: h, pts };
        }),
      )
        .then((histories) => {
          if (cancelled) return;
          const nonEmpty = histories.filter((x) => x.pts.length > 0);
          const costRounded = Math.round(liveCost * 100) / 100;

          if (nonEmpty.length === 0) {
            const now = Date.now();
            const prevTotal = holdings.reduce((sum, h) => {
              const px = h.category_id === 'cash' ? (h.manual_price ?? 1) : (h.prevClose || h.livePrice);
              return sum + toDisplayVal(h.quantity * px, h.quote_currency);
            }, 0);
            setPoints([
              { time: now - 3600_000, label: '稍早', value: Math.round(prevTotal * 100) / 100, cost: costRounded },
              { time: now, label: '現在', value: Math.round(liveNetWorth * 100) / 100, cost: costRounded },
            ]);
            setLoading(false);
            return;
          }

          if (range === '1D') {
            // Bucket intraday points into 15-min intervals over the union of active session points
            const bucketSet = new Set<number>();
            const perHoldingSeries = histories.map(({ holding, pts }) => {
              const sorted = [...pts].sort((a, b) => a.time - b.time);
              const byBucket = new Map<number, number>();
              for (const p of sorted) {
                const b = Math.floor(p.time / 900_000) * 900_000;
                byBucket.set(b, p.close);
                bucketSet.add(b);
              }
              const bucketEntries = Array.from(byBucket.entries()).sort((a, b) => a[0] - b[0]);
              return { holding, bucketEntries };
            });

            const sortedBuckets = Array.from(bucketSet).sort((a, b) => a - b);
            const curve: PortfolioHistoryPoint[] = [];

            if (sortedBuckets.length > 0) {
              // Anchor start of 1D curve at prevClose (true 1D baseline before intraday movement)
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
              });
            }

            if (curve.length > 0) {
              curve[curve.length - 1] = {
                ...curve[curve.length - 1],
                label: '即時',
                value: Math.round(liveNetWorth * 100) / 100,
                cost: costRounded,
              };
            }
            setPoints(curve);
            setLoading(false);
            return;
          }

          // Multi-day ranges (1W, 1M, 3M, 1Y, ALL): align all holdings on shared sorted date/month keys
          const dateToTs = new Map<string, number>();
          const perHoldingDates = histories.map(({ holding, pts }) => {
            const sorted = [...pts].sort((a, b) => a.time - b.time);
            const map = new Map<string, number>();
            for (const p of sorted) {
              const key = toDateKey(p.time, range);
              map.set(key, p.close);
              const existingTs = dateToTs.get(key) ?? 0;
              if (p.time > existingTs) dateToTs.set(key, p.time);
            }
            const ordered = Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
            return { holding, ordered };
          });

          let allKeys = Array.from(dateToTs.keys()).sort();
          if (range === '1W' && allKeys.length > 8) allKeys = allKeys.slice(-8);
          else if (range === '1M' && allKeys.length > 26) allKeys = allKeys.slice(-26);
          else if (range === '3M' && allKeys.length > 70) allKeys = allKeys.slice(-70);

          const curve: PortfolioHistoryPoint[] = allKeys.map((key) => {
            let totalVal = 0;
            for (const { holding, ordered } of perHoldingDates) {
              if (holding.category_id === 'cash') {
                totalVal += toDisplayVal(
                  holding.quantity * (holding.manual_price ?? 1),
                  holding.quote_currency,
                );
                continue;
              }
              if (ordered.length === 0) {
                totalVal += toDisplayVal(
                  holding.quantity * (holding.manual_price ?? holding.livePrice ?? holding.avg_cost),
                  holding.quote_currency,
                );
                continue;
              }
              let chosen = ordered[0][1];
              for (let i = 0; i < ordered.length; i += 1) {
                if (ordered[i][0] <= key) chosen = ordered[i][1];
                else break;
              }
              totalVal += toDisplayVal(holding.quantity * chosen, holding.quote_currency);
            }
            const ts = dateToTs.get(key) || Date.now();
            return {
              time: ts,
              label: formatKeyLabel(key, ts, range),
              value: Math.round(totalVal * 100) / 100,
              cost: costRounded,
            };
          });

          if (curve.length > 0) {
            curve[curve.length - 1] = {
              ...curve[curve.length - 1],
              value: Math.round(liveNetWorth * 100) / 100,
              cost: costRounded,
            };
          }
          setPoints(curve);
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
          setPoints(d.points || []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range, currency, holdingSignature, runtimeMode, fxRate]);

  const displayPoints = useMemo(() => {
    if (points.length === 0) return [];
    const copy = [...points];
    copy[copy.length - 1] = {
      ...copy[copy.length - 1],
      value: Math.round(liveNetWorth * 100) / 100,
      cost: Math.round(liveCost * 100) / 100,
    };
    return copy;
  }, [points, liveNetWorth, liveCost]);

  const rangeStartVal =
    range === 'ALL'
      ? liveCost
      : displayPoints.length > 0
        ? displayPoints[0].value
        : liveNetWorth;
  const rangeEndVal =
    displayPoints.length > 0 ? displayPoints[displayPoints.length - 1].value : liveNetWorth;
  const rangeDelta = rangeEndVal - rangeStartVal;
  const rangePct = rangeStartVal > 0 ? (rangeDelta / rangeStartVal) * 100 : 0;
  const isRangeUp = rangeDelta >= 0;
  const lineColor = isRangeUp ? mc.up : mc.down;

  const minVal = displayPoints.length
    ? Math.min(...displayPoints.map((p) => Math.min(p.value, p.cost))) * 0.985
    : 0;
  const maxVal = displayPoints.length
    ? Math.max(...displayPoints.map((p) => Math.max(p.value, p.cost))) * 1.015
    : 100;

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
            實線為歷史整合市值，虛線為總投入成本基準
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
                      <div style={{ color: ct.tooltipLabel, marginBottom: 6 }}>{label}</div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-ink-subtle">投組市值</span>
                          <span className="font-medium text-ink">
                            {hideAmounts ? MASK_AMOUNT : formatMoney(pt.value, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-ink-subtle">投入成本</span>
                          <span className="text-ink-muted">
                            {hideAmounts ? MASK_AMOUNT : formatMoney(pt.cost, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 pt-1 border-t border-hairline">
                          <span className="text-ink-subtle">相對成本</span>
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
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine
                y={liveCost}
                stroke={ct.refLine}
                strokeDasharray="4 4"
                ifOverflow="extendDomain"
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
