import React, { useCallback } from 'react';
import { ArrowDownRight, ArrowUpRight, Layers, TrendingUp } from 'lucide-react';
import { CurrencyCode, PortfolioSummary } from '../../types';
import { formatMoney, formatPercent } from '../../utils/format';
import { AnimatedNumber } from '../Motion/AnimatedNumber';
import { MorphIcon, SpotlightCard } from '../Motion/MotionPrimitives';

interface HeroNetWorthProps {
  summary: PortfolioSummary;
  currency: CurrencyCode;
  holdingCount: number;
  intervalMs: number;
}

export const HeroNetWorth: React.FC<HeroNetWorthProps> = ({
  summary,
  currency,
  holdingCount,
  intervalMs,
}) => {
  const isPnlUp = summary.totalUnrealizedPnl >= 0;
  const isDayUp = summary.totalDayPnl >= 0;

  const fmtMoney = useCallback((v: number) => formatMoney(v, currency), [currency]);
  const fmtSignedMoney = useCallback(
    (v: number) => formatMoney(v, currency, { showSign: true }),
    [currency],
  );
  const fmtPct = useCallback((v: number) => formatPercent(v), []);
  const fmtCount = useCallback((v: number) => String(Math.round(v)), []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 md:gap-4">
      {/* Main Hero Net Worth Card with Mouse Spotlight + Animated Number Counter */}
      <SpotlightCard className="lg:col-span-5 p-5 md:p-6 flex flex-col justify-between overflow-hidden">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[11.5px] md:text-[12px] uppercase tracking-[0.06em] font-medium text-ink-subtle">
            整合總資產淨值 ({currency})
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono-num bg-accent-soft text-accent border border-accent/25">
            {intervalMs}ms 即時估值
          </span>
        </div>

        <div className="text-[30px] sm:text-[36px] xl:text-[42px] font-semibold tracking-[-0.03em] font-mono-num text-ink leading-tight">
          <AnimatedNumber value={summary.totalNetWorth} format={fmtMoney} />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12.5px] md:text-[13px] font-mono-num font-medium"
            style={{
              color: isPnlUp ? 'var(--market-up)' : 'var(--market-down)',
              backgroundColor: isPnlUp ? 'var(--market-up-bg)' : 'var(--market-down-bg)',
            }}
          >
            <MorphIcon iconKey={isPnlUp ? 'up' : 'down'}>
              {isPnlUp ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
            </MorphIcon>
            <AnimatedNumber value={summary.totalUnrealizedPnl} format={fmtSignedMoney} />
            <span>
              (<AnimatedNumber value={summary.totalUnrealizedPercent} format={fmtPct} />)
            </span>
          </div>
          <span className="text-[12px] text-ink-subtle">總未實現損益</span>
        </div>
      </SpotlightCard>

      {/* 3 Secondary KPI Cards with Mouse Spotlight + Animated Number Counter */}
      <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3 md:gap-4">
        <SpotlightCard className="p-4 md:p-5 flex flex-col justify-between col-span-2 sm:col-span-1 min-w-0">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-ink-subtle">今日帳面損益</span>
            <TrendingUp className="w-4 h-4 text-ink-tertiary shrink-0" />
          </div>
          <div className="mt-2.5 min-w-0">
            <div
              className="text-[18px] xl:text-[21px] font-semibold font-mono-num tracking-[-0.02em] truncate"
              style={{ color: isDayUp ? 'var(--market-up)' : 'var(--market-down)' }}
            >
              <AnimatedNumber value={summary.totalDayPnl} format={fmtSignedMoney} />
            </div>
            <div
              className="mt-1 text-[12px] font-mono-num"
              style={{ color: isDayUp ? 'var(--market-up)' : 'var(--market-down)' }}
            >
              <AnimatedNumber value={summary.totalDayPercent} format={fmtPct} /> 今日變動
            </div>
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-4 md:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-ink-subtle">總投入成本</span>
            <Layers className="w-4 h-4 text-ink-tertiary shrink-0" />
          </div>
          <div className="mt-2.5 min-w-0">
            <div className="text-[18px] xl:text-[21px] font-semibold font-mono-num tracking-[-0.02em] text-ink truncate">
              <AnimatedNumber value={summary.totalCost} format={fmtMoney} />
            </div>
            <div className="mt-1 text-[11.5px] text-ink-subtle">
              橫跨 {summary.categoryBreakdown.length} 類資產
            </div>
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-4 md:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-ink-subtle">追蹤標的數</span>
            <span className="w-2 h-2 rounded-full bg-accent shrink-0" />
          </div>
          <div className="mt-2.5 min-w-0">
            <div className="text-[18px] xl:text-[21px] font-semibold font-mono-num tracking-[-0.02em] text-ink">
              <AnimatedNumber value={holdingCount} format={fmtCount} />{' '}
              <span className="text-[13px] font-normal text-ink-subtle">檔</span>
            </div>
            <div className="mt-1 text-[11.5px] text-ink-subtle truncate">
              {summary.categoryBreakdown[0]
                ? `最大：${summary.categoryBreakdown[0].name}`
                : '尚無持倉'}
            </div>
          </div>
        </SpotlightCard>
      </div>
    </div>
  );
};
