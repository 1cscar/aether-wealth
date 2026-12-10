import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, Reorder, motion } from 'framer-motion';
import { ArrowUpRight, GripVertical } from 'lucide-react';
import { PriceDirection } from '../../hooks/useQuoteStream';
import { CurrencyCode, EnrichedHolding } from '../../types';
import {
  formatMoney,
  formatPercent,
  formatQuantity,
  formatUnitPrice,
} from '../../utils/format';
import { AssetAvatar } from '../Common/AssetAvatar';
import { MotionButton, SPRING_SMOOTH, SPRING_SNAPPY, SpotlightCard } from '../Motion/MotionPrimitives';

const TICKER_ORDER_KEY = 'aetherwealth_ticker_order_v1';

interface LiveTickerStripProps {
  holdings: EnrichedHolding[];
  currency: CurrencyCode;
  toDisplay: (amount: number, from: CurrencyCode) => number;
  directions: Record<string, { dir: PriceDirection; seq: number }>;
  onSelectHolding: (holding: EnrichedHolding) => void;
}

function loadSavedOrder(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TICKER_ORDER_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export const LiveTickerStrip: React.FC<LiveTickerStripProps> = ({
  holdings,
  currency,
  toDisplay,
  directions,
  onSelectHolding,
}) => {
  const tradable = useMemo(
    () => holdings.filter((h) => h.category_id !== 'cash'),
    [holdings],
  );

  const [orderKeys, setOrderKeys] = useState<string[]>(() => loadSavedOrder());
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  // Sync saved order keys with active tradable holdings
  useEffect(() => {
    const currentKeys = tradable.map((h) => h.quoteKey);
    setOrderKeys((prev) => {
      const kept = prev.filter((k) => currentKeys.includes(k));
      const added = currentKeys.filter((k) => !kept.includes(k));
      const merged = [...kept, ...added];
      if (merged.length === prev.length && merged.every((k, i) => k === prev[i])) {
        return prev;
      }
      return merged;
    });
  }, [tradable]);

  const orderedHoldings = useMemo(() => {
    const map = new Map(tradable.map((h) => [h.quoteKey, h]));
    const list: EnrichedHolding[] = [];
    for (const k of orderKeys) {
      const found = map.get(k);
      if (found) list.push(found);
    }
    for (const h of tradable) {
      if (!orderKeys.includes(h.quoteKey)) list.push(h);
    }
    return list;
  }, [tradable, orderKeys]);

  const handleReorder = (nextKeys: string[]) => {
    setOrderKeys(nextKeys);
    try {
      localStorage.setItem(TICKER_ORDER_KEY, JSON.stringify(nextKeys));
    } catch {
      // ignore storage quota
    }
  };

  if (orderedHoldings.length === 0) return null;

  return (
    <SpotlightCard className="p-3.5 md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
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
          拖曳排序 · 點擊卡片展開明細與走勢
        </span>
      </div>

      <Reorder.Group
        axis="x"
        values={orderedHoldings.map((h) => h.quoteKey)}
        onReorder={handleReorder}
        className="flex flex-nowrap gap-2.5 overflow-x-auto no-scrollbar pb-1 items-start"
      >
        {orderedHoldings.map((h) => {
          const tick = directions[h.quoteKey];
          const flashClass =
            tick?.dir === 'up'
              ? 'animate-flash-up'
              : tick?.dir === 'down'
                ? 'animate-flash-down'
                : '';
          const isDayUp = h.dayChangePercent >= 0;
          const isPnlUp = h.unrealizedPnlDisplay >= 0;
          const displayPrice = toDisplay(h.livePrice, h.quote_currency);
          const expanded = expandedKey === h.quoteKey;
          const nativeCostCurrency: CurrencyCode =
            h.category_id === 'us_stock'
              ? 'USD'
              : h.category_id === 'crypto'
                ? 'USDT'
                : h.quote_currency;

          return (
            <Reorder.Item
              key={h.quoteKey}
              value={h.quoteKey}
              layout
              transition={SPRING_SMOOTH}
              whileDrag={{
                scale: 1.04,
                zIndex: 30,
                boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
              }}
              onClick={() => setExpandedKey(expanded ? null : h.quoteKey)}
              className={`min-w-[164px] ${
                expanded ? 'min-w-[238px]' : 'w-[172px]'
              } text-left p-3 rounded-xl bg-surface-2 hover:bg-surface-3 border transition-colors cursor-grab active:cursor-grabbing shrink-0 select-none ${
                expanded ? 'border-accent/60 bg-surface-3' : 'border-hairline hover:border-hairline-strong'
              } ${flashClass}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <AssetAvatar
                    logoUrl={h.logo_url}
                    symbol={h.symbol}
                    categoryId={h.category_id}
                    currency={h.quote_currency}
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
                <GripVertical className="w-3.5 h-3.5 text-ink-tertiary shrink-0 opacity-60" />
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

              {/* Expanding Card Detail Panel */}
              <AnimatePresence initial={false}>
                {expanded && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={SPRING_SNAPPY}
                    className="overflow-hidden"
                  >
                    <div className="mt-2.5 pt-2.5 border-t border-hairline space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-ink-subtle">持倉均價</span>
                        <span className="font-mono-num text-ink">
                          {formatUnitPrice(h.avg_cost, nativeCostCurrency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-ink-subtle">持有數量</span>
                        <span className="font-mono-num text-ink">
                          {formatQuantity(h.quantity)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-ink-subtle">未實現損益</span>
                        <span
                          className="font-mono-num font-medium"
                          style={{ color: isPnlUp ? 'var(--market-up)' : 'var(--market-down)' }}
                        >
                          {formatMoney(h.unrealizedPnlDisplay, currency, { showSign: true })}
                        </span>
                      </div>
                      <MotionButton
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectHolding(h);
                        }}
                        className="mt-1.5 w-full py-1.5 px-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <span>檢視完整走勢</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </MotionButton>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </Reorder.Item>
          );
        })}
      </Reorder.Group>
    </SpotlightCard>
  );
};
