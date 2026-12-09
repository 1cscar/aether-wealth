import React, { useEffect, useState } from 'react';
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
import { CurrencyCode, HistoryRange, PortfolioHistoryPoint, RuntimeMode, ThemeMode } from '../../types';
import { formatMoney } from '../../utils/format';
import { getChartTheme } from '../../utils/theme';

interface PortfolioChartProps {
  currency: CurrencyCode;
  theme: ThemeMode;
  runtimeMode: RuntimeMode;
  liveNetWorth: number;
  liveCost: number;
  holdingSignature: string;
}

const RANGES: HistoryRange[] = ['1D', '1W', '1M', '3M', '1Y'];

export const PortfolioChart: React.FC<PortfolioChartProps> = ({
  currency,
  theme,
  runtimeMode,
  liveNetWorth,
  liveCost,
  holdingSignature,
}) => {
  const [range, setRange] = useState<HistoryRange>('1M');
  const [points, setPoints] = useState<PortfolioHistoryPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const ct = getChartTheme(theme);

  useEffect(() => {
    if (runtimeMode === 'cloud') {
      const now = Date.now();
      setPoints([
        { time: now - 3600_000, label: '稍早', value: liveNetWorth, cost: liveCost },
        { time: now, label: '現在', value: liveNetWorth, cost: liveCost },
      ]);
      setLoading(false);
      return;
    }
    if (runtimeMode !== 'server') return;
    let cancelled = false;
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
  }, [range, currency, holdingSignature, runtimeMode]);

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

  const minVal = displayPoints.length
    ? Math.min(...displayPoints.map((p) => Math.min(p.value, p.cost))) * 0.985
    : 0;
  const maxVal = displayPoints.length
    ? Math.max(...displayPoints.map((p) => Math.max(p.value, p.cost))) * 1.015
    : 100;

  return (
    <div className="surface-card p-5 md:p-6 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 md:mb-5">
        <div>
          <h2 className="text-[15px] font-medium text-ink tracking-[-0.01em]">
            投組淨值歷史走勢
          </h2>
          <p className="text-[12px] text-ink-subtle mt-0.5">
            實線為即時整合市值，虛線為總投入成本基準
          </p>
        </div>

        <div className="flex items-center p-0.5 rounded-full bg-canvas border border-hairline">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`px-2.5 md:px-3 py-1 rounded-full text-[11.5px] md:text-[12px] font-mono-num transition-colors cursor-pointer ${
                range === r
                  ? 'bg-surface-3 text-ink border border-hairline-strong'
                  : 'text-ink-subtle hover:text-ink-muted border border-transparent'
              }`}
            >
              {r}
            </button>
          ))}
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
                <linearGradient id="netWorthGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={ct.accent} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={ct.accent} stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={ct.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                stroke={ct.axisTick}
                tick={{ fill: ct.axisTick, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                minTickGap={28}
              />
              <YAxis
                domain={[minVal, maxVal]}
                stroke={ct.axisTick}
                tick={{ fill: ct.axisTick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                width={68}
                tickFormatter={(v) => formatMoney(Number(v), currency, { compact: true, decimals: 0 })}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: ct.tooltipBg,
                  border: `1px solid ${ct.tooltipBorder}`,
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: ct.tooltipText,
                }}
                formatter={(val: number, name: string) => [
                  formatMoney(val, currency),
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
                stroke={ct.accent}
                strokeWidth={2}
                fill="url(#netWorthGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};
