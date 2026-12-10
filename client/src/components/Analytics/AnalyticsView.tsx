import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  PortfolioSummary,
  ThemeMode,
  Transaction,
} from '../../types';
import { formatMoney, formatPercent } from '../../utils/format';
import { computeRealizedPnlByHolding } from '../../utils/portfolioTimeline';
import { getChartTheme, getMarketColors, getNumFontFamily } from '../../utils/theme';

interface AnalyticsViewProps {
  holdings: EnrichedHolding[];
  transactions: Transaction[];
  summary: PortfolioSummary;
  currency: CurrencyCode;
  colorScheme: ColorScheme;
  theme: ThemeMode;
  fxRate: number;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  holdings,
  transactions,
  summary,
  currency,
  colorScheme,
  theme,
  fxRate,
}) => {
  const { hideAmounts } = usePrivacy();
  const ct = getChartTheme(theme);
  const mc = getMarketColors(theme, colorScheme);
  const numFont = getNumFontFamily();
  const upColor = mc.up;
  const downColor = mc.down;

  const pnlData = holdings
    .filter((h) => h.category_id !== 'cash')
    .map((h) => ({
      name: h.symbol,
      displayName: h.display_name,
      pnl: Math.round(h.unrealizedPnlDisplay),
      pct: Number(h.unrealizedPnlPercent.toFixed(2)),
    }))
    .sort((a, b) => b.pnl - a.pnl);

  const catComparison = summary.categoryBreakdown.map((c) => ({
    name: c.name,
    cost: Math.round(c.cost),
    value: Math.round(c.value),
  }));

  const twdNative = holdings
    .filter((h) => h.quote_currency === 'TWD')
    .reduce((s, h) => s + h.marketValueDisplay, 0);
  const usdNative = holdings
    .filter((h) => h.quote_currency === 'USD' || h.quote_currency === 'USDT')
    .reduce((s, h) => s + h.marketValueDisplay, 0);
  const total = twdNative + usdNative || 1;

  const realizedNativeMap = computeRealizedPnlByHolding(holdings, transactions);
  const toDisplayAmt = (amt: number, quoteCur: CurrencyCode) => {
    const norm = quoteCur === 'USDT' ? 'USD' : quoteCur;
    const target = currency === 'USDT' ? 'USD' : currency;
    if (norm === target) return amt;
    return target === 'TWD' ? amt * fxRate : amt / fxRate;
  };
  const totalRealizedDisplay = holdings.reduce(
    (s, h) => s + toDisplayAmt(realizedNativeMap[h.quoteKey] || 0, h.quote_currency),
    0,
  );
  const hasRealized = Math.abs(totalRealizedDisplay) > 0.01;
  const totalCombinedPnl = summary.totalUnrealizedPnl + totalRealizedDisplay;

  return (
    <div className="space-y-5 md:space-y-6">
      {hasRealized && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="surface-card p-4">
            <div className="text-[11.5px] text-ink-subtle">未實現帳面損益 ({currency})</div>
            <div
              className="text-[20px] font-mono-num font-semibold mt-1"
              style={{
                color: summary.totalUnrealizedPnl >= 0 ? 'var(--market-up)' : 'var(--market-down)',
              }}
            >
              {hideAmounts
                ? MASK_AMOUNT
                : formatMoney(summary.totalUnrealizedPnl, currency, { showSign: true })}
            </div>
          </div>
          <div className="surface-card p-4">
            <div className="text-[11.5px] text-ink-subtle">已實現賣出損益 ({currency})</div>
            <div
              className="text-[20px] font-mono-num font-semibold mt-1"
              style={{
                color: totalRealizedDisplay >= 0 ? 'var(--market-up)' : 'var(--market-down)',
              }}
            >
              {hideAmounts
                ? MASK_AMOUNT
                : formatMoney(totalRealizedDisplay, currency, { showSign: true })}
            </div>
          </div>
          <div className="surface-card p-4">
            <div className="text-[11.5px] text-ink-subtle">合計總投資損益 ({currency})</div>
            <div
              className="text-[20px] font-mono-num font-semibold mt-1"
              style={{
                color: totalCombinedPnl >= 0 ? 'var(--market-up)' : 'var(--market-down)',
              }}
            >
              {hideAmounts
                ? MASK_AMOUNT
                : formatMoney(totalCombinedPnl, currency, { showSign: true })}
            </div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 md:gap-6">
        <div className="surface-card p-5 md:p-6">
          <h3 className="text-[15px] font-medium text-ink">各標的未實現損益 ({currency})</h3>
          <p className="text-[12px] text-ink-subtle mt-0.5 mb-4">
            即時比較每檔持倉之帳面獲利與虧損貢獻
          </p>
          <div className="h-[280px] md:h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pnlData} layout="vertical" margin={{ top: 4, right: 20, left: 4, bottom: 4 }}>
                <CartesianGrid stroke={ct.grid} strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: ct.axisTick, fontSize: 11, fontFamily: numFont }}
                  tickFormatter={(v) =>
                    hideAmounts
                      ? MASK_SHORT
                      : formatMoney(Number(v), currency, { compact: true, decimals: 0 })
                  }
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fill: ct.axisLabel, fontSize: 11.5, fontFamily: numFont }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                />
                <Tooltip
                  cursor={{
                    fill:
                      theme === 'light'
                        ? 'rgba(15, 23, 42, 0.05)'
                        : 'rgba(255, 255, 255, 0.06)',
                  }}
                  contentStyle={{
                    backgroundColor: ct.tooltipBg,
                    border: `1px solid ${ct.tooltipBorder}`,
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: ct.tooltipText,
                  }}
                  itemStyle={{ color: ct.tooltipText }}
                  labelStyle={{ color: ct.tooltipText, fontWeight: 600, marginBottom: 4 }}
                  formatter={(v: number) => [
                    hideAmounts ? MASK_AMOUNT : formatMoney(v, currency, { showSign: true }),
                    '未實現損益',
                  ]}
                />
                <ReferenceLine x={0} stroke={ct.axisTick} strokeDasharray="3 3" />
                <Bar dataKey="pnl" radius={[4, 4, 4, 4]} isAnimationActive={false}>
                  {pnlData.map((entry) => (
                    <Cell key={entry.name} fill={entry.pnl >= 0 ? upColor : downColor} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card p-5 md:p-6">
          <h3 className="text-[15px] font-medium text-ink">市場類別：投入成本 vs 即時現值</h3>
          <p className="text-[12px] text-ink-subtle mt-0.5 mb-4">
            橫向對比各市場資金規模與淨報酬空間
          </p>
          <div className="h-[280px] md:h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={catComparison} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid stroke={ct.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: ct.axisLabel, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: ct.axisTick, fontSize: 11, fontFamily: numFont }}
                  tickFormatter={(v) =>
                    hideAmounts
                      ? MASK_SHORT
                      : formatMoney(Number(v), currency, { compact: true, decimals: 0 })
                  }
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip
                  cursor={{
                    fill:
                      theme === 'light'
                        ? 'rgba(15, 23, 42, 0.05)'
                        : 'rgba(255, 255, 255, 0.06)',
                  }}
                  contentStyle={{
                    backgroundColor: ct.tooltipBg,
                    border: `1px solid ${ct.tooltipBorder}`,
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: ct.tooltipText,
                  }}
                  itemStyle={{ color: ct.tooltipText }}
                  labelStyle={{ color: ct.tooltipText, fontWeight: 600, marginBottom: 4 }}
                  formatter={(v: number, name: string) => [
                    hideAmounts ? MASK_AMOUNT : formatMoney(v, currency),
                    name === 'cost' ? '投入成本' : '即時現值',
                  ]}
                />
                <Bar dataKey="cost" fill={ct.costBar} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="value" fill={ct.accent} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="surface-card p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-[15px] font-medium text-ink">計價幣別曝險分佈</h3>
            <p className="text-[12px] text-ink-subtle mt-0.5">
              檢視新台幣計價資產（台股/現金）與美元計價資產（美股/加密貨幣）比重
            </p>
          </div>
          <div className="flex items-center gap-4 text-[12.5px] font-mono-num">
            <span className="text-accent">TWD {formatPercent((twdNative / total) * 100, false)}</span>
            <span className="text-sky-400">USD {formatPercent((usdNative / total) * 100, false)}</span>
          </div>
        </div>
        <div className="h-3 w-full rounded-full bg-surface-2 overflow-hidden flex">
          <div className="h-full bg-accent" style={{ width: `${(twdNative / total) * 100}%` }} />
          <div className="h-full bg-sky-400" style={{ width: `${(usdNative / total) * 100}%` }} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4 mt-4 text-[13px]">
          <div className="p-4 rounded-xl bg-surface-2 border border-hairline flex justify-between">
            <span className="text-ink-subtle">TWD 原生資產換算現值</span>
            <span className="font-mono-num text-ink">
              {hideAmounts ? MASK_AMOUNT : formatMoney(twdNative, currency)}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-surface-2 border border-hairline flex justify-between">
            <span className="text-ink-subtle">USD 原生資產換算現值</span>
            <span className="font-mono-num text-ink">
              {hideAmounts ? MASK_AMOUNT : formatMoney(usdNative, currency)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
