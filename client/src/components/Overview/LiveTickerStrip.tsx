import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, Reorder, motion, useDragControls } from 'framer-motion';
import { ArrowUpRight, GripVertical } from 'lucide-react';
import { MASK_AMOUNT, MASK_SHORT, usePrivacy } from '../../contexts/PrivacyContext';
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

interface TickerCardItemProps {
  holding: EnrichedHolding;
  currency: CurrencyCode;
  displayPrice: number;
  flashClass: string;
  tickSeq: number;
  expanded: boolean;
  onToggleExpand: () => void;
  onSelectHolding: (holding: EnrichedHolding) => void;
}

const TickerCardItem: React.FC<TickerCardItemProps> = ({
  holding: h,
  currency,
  displayPrice,
  flashClass,
  tickSeq,
  expanded,
  onToggleExpand,
  onSelectHolding,
}) => {
  const dragControls = useDragControls();
  const { hideAmounts } = usePrivacy();
  const isDayUp = h.dayChangePercent >= 0;
  const isPnlUp = h.unrealizedPnlDisplay >= 0;
  const nativeCostCurrency: CurrencyCode =
    h.category_id === 'us_stock'
      ? 'USD'
      : h.category_id === 'crypto'
        ? 'USDT'
        : h.quote_currency;

  return (
    <Reorder.Item
      value={h.quoteKey}
      dragListener={false}
      dragControls={dragControls}
      layout
      transition={SPRING_SMOOTH}
      whileDrag={{
        scale: 1.04,
        zIndex: 30,
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
      }}
      onClick={onToggleExpand}
      style={{ touchAction: 'pan-x pan-y' }}
      className={`text-left p-3 rounded-xl bg-surface-2 hover:bg-surface-3 border transition-colors cursor-pointer shrink-0 select-none ${
        expanded
          ? 'w-[244px] min-w-[244px] border-accent/60 bg-surface-3'
          : 'w-[204px] min-w-[204px] max-w-[204px] border-hairline hover:border-hairline-strong'
      } ${flashClass}`}
    >
      <div className="flex items-center justify-between gap-2 h-8">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <AssetAvatar
            logoUrl={h.logo_url}
            symbol={h.symbol}
            categoryId={h.category_id}
            currency={h.quote_currency}
            color={h.categoryColor}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-semibold font-mono-num text-ink truncate leading-tight">
              {h.symbol}
            </div>
            <div className="text-[10.5px] text-ink-subtle truncate leading-tight">
              {h.display_name}
            </div>
          </div>
        </div>
        <button
          type="button"
          aria-label="按住拖曳排序"
          title="按住拖曳排序"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            e.stopPropagation();
            dragControls.start(e);
          }}
          style={{ touchAction: 'none' }}
          className="p-1 -mr-1 rounded-md text-ink-tertiary hover:text-ink-muted hover:bg-surface-1/60 cursor-grab active:cursor-grabbing shrink-0"
        >
          <GripVertical className="w-3.5 h-3.5 opacity-70" />
        </button>
      </div>

      <div
        key={tickSeq}
        className={`mt-2 h-5 flex items-center rounded px-1 -mx-1 ${flashClass}`}
      >
        <span className="text-[13px] font-mono-num font-medium text-ink whitespace-nowrap truncate block w-full tabular-nums">
          {formatUnitPrice(displayPrice, currency)}
        </span>
      </div>

      <div className="mt-1 h-4 flex items-center justify-between gap-1 whitespace-nowrap">
        <span className="text-[10.5px] text-ink-subtle">今日</span>
        <span
          className="text-[11px] font-mono-num font-medium tabular-nums"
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
                  {hideAmounts ? MASK_AMOUNT : formatUnitPrice(h.avg_cost, nativeCostCurrency)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-subtle">持有數量</span>
                <span className="font-mono-num text-ink">
                  {hideAmounts ? MASK_SHORT : formatQuantity(h.quantity)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-subtle">未實現損益</span>
                <span
                  className="font-mono-num font-medium"
                  style={{ color: isPnlUp ? 'var(--market-up)' : 'var(--market-down)' }}
                >
                  {hideAmounts
                    ? MASK_AMOUNT
                    : formatMoney(h.unrealizedPnlDisplay, currency, { showSign: true })}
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
};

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
          拖曳手把排序 · 點擊卡片展開明細與走勢
        </span>
      </div>

      <Reorder.Group
        axis="x"
        values={orderedHoldings.map((h) => h.quoteKey)}
        onReorder={handleReorder}
        style={{ touchAction: 'pan-x pan-y' }}
        className="flex flex-nowrap gap-2.5 overflow-x-auto no-scrollbar pb-1 items-start touch-pan-x"
      >
        {orderedHoldings.map((h) => {
          const tick = directions[h.quoteKey];
          const flashClass =
            tick?.dir === 'up'
              ? 'animate-flash-up'
              : tick?.dir === 'down'
                ? 'animate-flash-down'
                : '';
          const displayPrice = toDisplay(h.livePrice, h.quote_currency);
          return (
            <TickerCardItem
              key={h.quoteKey}
              holding={h}
              currency={currency}
              displayPrice={displayPrice}
              flashClass={flashClass}
              tickSeq={tick?.seq ?? 0}
              expanded={expandedKey === h.quoteKey}
              onToggleExpand={() =>
                setExpandedKey((prev) => (prev === h.quoteKey ? null : h.quoteKey))
              }
              onSelectHolding={onSelectHolding}
            />
          );
        })}
      </Reorder.Group>
    </SpotlightCard>
  );
};
