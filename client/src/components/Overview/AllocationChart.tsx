import React from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { MASK_AMOUNT, usePrivacy } from '../../contexts/PrivacyContext';
import { CurrencyCode, PortfolioSummary, ThemeMode } from '../../types';
import { formatMoney, formatPercent } from '../../utils/format';
import { getChartTheme } from '../../utils/theme';
import { SpotlightCard } from '../Motion/MotionPrimitives';

interface AllocationChartProps {
  summary: PortfolioSummary;
  currency: CurrencyCode;
  theme: ThemeMode;
  onSelectCategory?: (categoryId: string) => void;
}

export const AllocationChart: React.FC<AllocationChartProps> = ({
  summary,
  currency,
  theme,
  onSelectCategory,
}) => {
  const { hideAmounts } = usePrivacy();
  const data = summary.categoryBreakdown;
  const ct = getChartTheme(theme);

  return (
    <SpotlightCard className="p-5 md:p-6 flex flex-col justify-between h-full">
      <div>
        <h2 className="text-[15px] font-medium text-ink tracking-[-0.01em]">
          資產類別配置
        </h2>
        <p className="text-[12px] text-ink-subtle mt-0.5">點擊類別可快速檢視該市場持倉</p>
      </div>

      {data.length === 0 ? (
        <div className="h-[240px] flex items-center justify-center text-[13px] text-ink-subtle">
          尚無配置資料
        </div>
      ) : (
        <>
          <div className="h-[185px] w-full my-2 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={54}
                  outerRadius={76}
                  paddingAngle={3}
                  stroke={ct.pieStroke}
                  strokeWidth={2}
                  isAnimationActive={false}
                >
                  {data.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={entry.color}
                      className="cursor-pointer outline-none"
                      onClick={() => onSelectCategory?.(entry.id)}
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: ct.tooltipBg,
                    border: `1px solid ${ct.tooltipBorder}`,
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: ct.tooltipText,
                  }}
                  itemStyle={{ color: ct.tooltipText }}
                  labelStyle={{ color: ct.tooltipText, fontWeight: 600 }}
                  formatter={(v: number) => [
                    hideAmounts ? MASK_AMOUNT : formatMoney(v, currency),
                    '現值',
                  ]}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-[11px] text-ink-subtle">類別數</span>
              <span className="text-[18px] font-mono-num font-semibold text-ink">
                {data.length}
              </span>
            </div>
          </div>

          <div className="space-y-2.5 mt-2">
            {data.map((cat) => (
              <button
                key={cat.id}
                onClick={() => onSelectCategory?.(cat.id)}
                className="w-full text-left group cursor-pointer"
              >
                <div className="flex items-center justify-between text-[12.5px] mb-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="text-ink-muted group-hover:text-ink transition-colors">
                      {cat.name}
                    </span>
                    <span className="text-[11px] text-ink-tertiary">({cat.count})</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono-num">
                    <span className="text-ink-muted">
                      {hideAmounts ? MASK_AMOUNT : formatMoney(cat.value, currency)}
                    </span>
                    <span className="text-ink-subtle w-12 text-right">
                      {formatPercent(cat.weight, false)}
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(2, cat.weight))}%`,
                      backgroundColor: cat.color,
                    }}
                  />
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </SpotlightCard>
  );
};
