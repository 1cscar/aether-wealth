import React, { useEffect, useState } from 'react';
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
            return { holding: h, pts: [] as Array<{ time: number; label: string; close: number }> };
          }
          const pts = await cloudClient.fetchAssetHistoryCloud(h.symbol, h.category_id, range);
          return { holding: h, pts };
        }),
      )
        .then((histories) => {
          if (cancelled) return;
          const longest = histories
            .filter((x) => x.pts.length > 0)
            .sort((a, b) => b.pts.length - a.pts.length)[0];

          if (!longest) {
            const now = Date.now();
            setPoints([
              { time: now - 3600_000, label: '稍早', value: liveNetWorth, cost: liveCost },
              { time: now, label: '現在', value: liveNetWorth, cost: liveCost },
            ]);
            setLoading(false);
            return;
          }

          const lookupPriceAt = (
            pts: Array<{ time: number; close: number }>,
            targetTime: number,
            fallback: number,
          ): number => {
            if (pts.length === 0) return fallback;
            let chosen = pts[0].close;
            for (let i = 0; i < pts.length; i += 1) {
              if (pts[i].time <= targetTime) chosen = pts[i].close;
              else break;
            }
            return chosen;
          };

          const curve: PortfolioHistoryPoint[] = longest.pts.map((refPt) => {
            let totalVal = 0;
            for (const { holding, pts } of histories) {
              const fallbackPx = holding.manual_price ?? holding.livePrice ?? holding.avg_cost;
              const px =
                holding.category_id === 'cash'
                  ? (holding.manual_price ?? 1)
                  : lookupPriceAt(pts, refPt.time, fallbackPx);
              totalVal += toDisplayVal(holding.quantity * px, holding.quote_currency);
            }
            return {
              time: refPt.time,
              label: refPt.label,
              value: Math.round(totalVal * 100) / 100,
              cost: Math.round(liveCost * 100) / 100,
            };
          });

          if (curve.length > 0) {
            curve[curve.length - 1] = {
              ...curve[curve.length - 1],
              value: Math.round(liveNetWorth * 100) / 100,
              cost: Math.round(liveCost * 100) / 100,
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

  const displayPoints = React.useMemo(() => {
    if (points.length === 0) return [];
    const copy = [...points];
    copy[copy.length - 1] = {
      ...copy[copy.length - 1],
      value: Math.round(liveNetWorth * 100) / 100,
      cost: Math.round(liveCost * 100) / 100,
    };
    return copy;
  }, [points, liveNetWorth, liveCost]);

  const rangeStartVal = displayPoints.length > 0 ? displayPoints[0].value : liveNetWorth;
  const rangeEndVal = displayPoints.length > 0 ? displayPoints[displayPoints.length - 1].value : liveNetWorth;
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
            實線為即時整合市值，虛線為總投入成本基準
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
                contentStyle={{
                  backgroundColor: ct.tooltipBg,
                  border: `1px solid ${ct.tooltipBorder}`,
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: ct.tooltipText,
                  fontFamily: numFont,
                }}
                formatter={(val: number, name: string) => [
                  hideAmounts ? MASK_AMOUNT : formatMoney(val, currency),
                  name === 'value' ? '投組市值' : '投入成本',
                ]}
                labelStyle={{ color: ct.tooltipLabel, marginBottom: 4 }}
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
