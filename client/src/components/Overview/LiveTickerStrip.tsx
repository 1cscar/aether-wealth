import React from 'react';
import { PriceDirection } from '../../hooks/useQuoteStream';
import { CurrencyCode, EnrichedHolding } from '../../types';
import { formatPercent, formatUnitPrice } from '../../utils/format';
import { AssetAvatar } from '../Common/AssetAvatar';

interface LiveTickerStripProps {
  holdings: EnrichedHolding[];
  currency: CurrencyCode;
  toDisplay: (amount: number, from: CurrencyCode) => number;
  directions: Record<string, { dir: PriceDirection; seq: number }>;
  onSelectHolding: (holding: EnrichedHolding) => void;
}

export const LiveTickerStrip: React.FC<LiveTickerStripProps> = ({
  holdings,
  currency,
  toDisplay,
  directions,
  onSelectHolding,
}) => {
  const tradable = holdings.filter((h) => h.category_id !== 'cash');
  if (tradable.length === 0) return null;

  return (
    <div className="surface-card p-3.5 md:p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span
            className="w-2 h-2 rounded-full animate-pulse"
            style={{ backgroundColor: 'var(--market-up)' }}
          />
          <h3 className="text-[13px] font-medium text-ink-muted">
            即時報價監控板
          </h3>
        </div>
        <span className="text-[11px] text-ink-subtle">
          點擊檢視歷史走勢與成本線
        </span>
      </div>

      <div className="flex md:grid md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8 gap-2.5 overflow-x-auto md:overflow-visible snap-x no-scrollbar pb-1 md:pb-0">
        {tradable.map((h) => {
          const tick = directions[h.quoteKey];
          const flashClass =
            tick?.dir === 'up'
              ? 'animate-flash-up'
              : tick?.dir === 'down'
                ? 'animate-flash-down'
                : '';
          const isDayUp = h.dayChangePercent >= 0;
          const displayPrice = toDisplay(h.livePrice, h.quote_currency);

          return (
            <button
              key={`${h.id}-${tick?.seq ?? 0}`}
              onClick={() => onSelectHolding(h)}
              className={`min-w-[146px] md:min-w-0 snap-start text-left p-3 rounded-xl bg-surface-2 hover:bg-surface-3 border border-hairline hover:border-hairline-strong transition-colors cursor-pointer shrink-0 ${flashClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AssetAvatar
                    logoUrl={h.logo_url}
                    symbol={h.symbol}
                    color={h.categoryColor}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold font-mono-num text-ink truncate">
                      {h.symbol}
                    </div>
                    <div className="text-[10.5px] text-ink-subtle truncate">
                      {h.display_name}
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0.5">
                <span className="text-[13px] font-mono-num font-medium text-ink">
                  {formatUnitPrice(displayPrice, currency)}
                </span>
                <span
                  className="text-[11px] font-mono-num"
                  style={{ color: isDayUp ? 'var(--market-up)' : 'var(--market-down)' }}
                >
                  {formatPercent(h.dayChangePercent)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
