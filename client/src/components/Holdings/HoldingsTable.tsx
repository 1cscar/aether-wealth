import React, { useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { ArrowDown, ArrowUpDown, Pencil, Search, Trash2 } from 'lucide-react';
import { MASK_AMOUNT, MASK_SHORT, usePrivacy } from '../../contexts/PrivacyContext';
import { PriceDirection } from '../../hooks/useQuoteStream';
import { AssetCategory, CurrencyCode, EnrichedHolding } from '../../types';
import {
  formatMoney,
  formatPercent,
  formatQuantity,
  formatUnitPrice,
} from '../../utils/format';
import { AssetAvatar } from '../Common/AssetAvatar';
import {
  ExpandingButton,
  MotionButton,
  SPRING_SNAPPY,
  SPRING_SORT,
  SpotlightCard,
} from '../Motion/MotionPrimitives';
import { Sparkline } from './Sparkline';

interface HoldingsTableProps {
  holdings: EnrichedHolding[];
  categories: AssetCategory[];
  currency: CurrencyCode;
  toDisplay: (amount: number, from: CurrencyCode) => number;
  directions: Record<string, { dir: PriceDirection; seq: number }>;
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  onSelectHolding: (holding: EnrichedHolding) => void;
  onEditHolding: (holding: EnrichedHolding) => void;
  onDeleteHolding: (id: number) => void;
  compact?: boolean;
}

type SortKey = 'marketValue' | 'pnl' | 'pnlPercent' | 'dayChange' | 'weight';

const getNativeCostCurrency = (h: EnrichedHolding): CurrencyCode =>
  h.category_id === 'us_stock'
    ? 'USD'
    : h.category_id === 'crypto'
      ? 'USDT'
      : h.quote_currency;

export const HoldingsTable: React.FC<HoldingsTableProps> = ({
  holdings,
  categories,
  currency,
  toDisplay,
  directions,
  selectedCategory,
  onSelectCategory,
  onSelectHolding,
  onEditHolding,
  onDeleteHolding,
  compact = false,
}) => {
  const { hideAmounts } = usePrivacy();
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('marketValue');
  const [sortAsc, setSortAsc] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return holdings
      .filter((h) => {
        if (selectedCategory !== 'all' && h.category_id !== selectedCategory) return false;
        if (!q) return true;
        return (
          h.symbol.toLowerCase().includes(q) ||
          h.display_name.toLowerCase().includes(q) ||
          h.categoryName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const getVal = (item: EnrichedHolding) => {
          switch (sortKey) {
            case 'pnl':
              return item.unrealizedPnlDisplay;
            case 'pnlPercent':
              return item.unrealizedPnlPercent;
            case 'dayChange':
              return item.dayChangePercent;
            case 'weight':
              return item.weightPercent;
            default:
              return item.marketValueDisplay;
          }
        };
        const diff = getVal(a) - getVal(b);
        return sortAsc ? diff : -diff;
      });
  }, [holdings, selectedCategory, search, sortKey, sortAsc]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-60" />;
    return (
      <motion.span
        animate={{ rotate: sortAsc ? 180 : 0 }}
        transition={SPRING_SNAPPY}
        className="inline-flex text-accent"
      >
        <ArrowDown className="w-3 h-3" />
      </motion.span>
    );
  };

  return (
    <SpotlightCard className="overflow-hidden">
      {/* Header & Animated Tab Indicator Filter Bar */}
      <div className="p-3.5 md:px-6 md:py-4 border-b border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
          <motion.button
            whileTap={{ scale: 0.95 }}
            transition={SPRING_SNAPPY}
            onClick={() => onSelectCategory('all')}
            className={`relative px-3 py-1.5 rounded-full text-[12px] shrink-0 transition-colors cursor-pointer ${
              selectedCategory === 'all'
                ? 'text-white font-medium'
                : 'bg-surface-2 text-ink-subtle hover:text-ink-muted border border-hairline'
            }`}
          >
            {selectedCategory === 'all' && (
              <motion.span
                layoutId="holdings-cat-pill"
                transition={SPRING_SNAPPY}
                className="absolute inset-0 rounded-full bg-accent"
              />
            )}
            <span className="relative z-10">全部 ({holdings.length})</span>
          </motion.button>
          {categories.map((cat) => {
            const count = holdings.filter((h) => h.category_id === cat.id).length;
            const active = selectedCategory === cat.id;
            return (
              <motion.button
                key={cat.id}
                whileTap={{ scale: 0.95 }}
                transition={SPRING_SNAPPY}
                onClick={() => onSelectCategory(cat.id)}
                className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-white font-medium'
                    : 'bg-surface-2 text-ink-subtle hover:text-ink-muted border border-hairline'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="holdings-cat-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-full bg-accent"
                  />
                )}
                <span
                  className="w-2 h-2 rounded-full relative z-10"
                  style={{ backgroundColor: active ? '#ffffff' : cat.color }}
                />
                <span className="relative z-10">{cat.name}</span>
                <span className="text-[11px] opacity-80 relative z-10">{count}</span>
              </motion.button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-60 shrink-0">
          <Search className="w-3.5 h-3.5 text-ink-tertiary absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜尋代號或名稱..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[12.5px] text-ink placeholder:text-ink-tertiary"
          />
        </div>
      </div>

      {/* Mobile Card List (< md) with Animated Sorting */}
      <LayoutGroup id="holdings-mobile-sort">
        <div className="md:hidden divide-y divide-hairline">
          {filtered.length === 0 ? (
            <div className="py-10 px-4 text-center text-[13px] text-ink-subtle">
              沒有符合條件的資產持倉，請點擊右上角「+」建立部位。
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {filtered.map((h) => {
                const tick = directions[h.quoteKey];
                const flashClass =
                  tick?.dir === 'up'
                    ? 'animate-flash-up'
                    : tick?.dir === 'down'
                      ? 'animate-flash-down'
                      : '';
                const isDayUp = h.dayChangePercent >= 0;
                const isPnlUp = h.unrealizedPnlDisplay >= 0;
                const displayUnitPrice = toDisplay(h.livePrice, h.quote_currency);
                const nativeCostCurrency = getNativeCostCurrency(h);

                return (
                  <motion.div
                    key={h.quoteKey}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
                    transition={SPRING_SORT}
                    onClick={() => onSelectHolding(h)}
                    className="p-4 active:bg-surface-2 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <AssetAvatar
                          logoUrl={h.logo_url}
                          symbol={h.symbol}
                          categoryId={h.category_id}
                          currency={h.quote_currency}
                          color={h.categoryColor}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[14px] text-ink truncate">
                              {h.display_name}
                            </span>
                            {h.isLiveStream && (
                              <span
                                className="text-[9.5px] px-1.5 py-0.2 rounded font-mono-num"
                                style={{
                                  color: 'var(--market-up)',
                                  backgroundColor: 'var(--market-up-bg)',
                                }}
                              >
                                WS
                              </span>
                            )}
                          </div>
                          <div className="text-[11.5px] text-ink-subtle font-mono-num mt-0.5">
                            {h.symbol} · {hideAmounts ? MASK_SHORT : formatQuantity(h.quantity)} 單位 · 均價{' '}
                            {hideAmounts ? MASK_AMOUNT : formatUnitPrice(h.avg_cost, nativeCostCurrency)}
                          </div>
                        </div>
                      </div>

                      <div
                        key={`${h.id}-mob-${tick?.seq ?? 0}`}
                        className={`text-right font-mono-num shrink-0 px-1.5 py-0.5 rounded-lg ${flashClass}`}
                      >
                        <div className="text-[14px] font-semibold text-ink">
                          {formatUnitPrice(displayUnitPrice, currency)}
                        </div>
                        <div
                          className="text-[11px]"
                          style={{ color: isDayUp ? 'var(--market-up)' : 'var(--market-down)' }}
                        >
                          {formatPercent(h.dayChangePercent)} 今日
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-hairline/70 flex items-center justify-between text-[12px]">
                      <div>
                        <span className="text-ink-subtle mr-1.5">現值</span>
                        <span className="font-mono-num font-semibold text-ink">
                          {hideAmounts ? MASK_AMOUNT : formatMoney(h.marketValueDisplay, currency)}
                        </span>
                        <span className="text-ink-tertiary font-mono-num ml-1.5">
                          ({h.weightPercent.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className="font-mono-num font-medium"
                          style={{ color: isPnlUp ? 'var(--market-up)' : 'var(--market-down)' }}
                        >
                          {hideAmounts
                            ? MASK_AMOUNT
                            : formatMoney(h.unrealizedPnlDisplay, currency, { showSign: true })}{' '}
                          ({formatPercent(h.unrealizedPnlPercent)})
                        </span>
                        <MotionButton
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditHolding(h);
                          }}
                          className="p-1 rounded-md text-ink-subtle hover:text-ink"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </MotionButton>
                        <MotionButton
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteHolding(h.id);
                          }}
                          className="p-1 rounded-md text-ink-subtle hover:text-[var(--market-down)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </MotionButton>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>
      </LayoutGroup>

      {/* Tablet / Desktop Table (md+) with Animated Sorting & Expanding Action Buttons */}
      <LayoutGroup id="holdings-desktop-sort">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-surface-2/60 text-[11px] uppercase tracking-[0.05em] text-ink-subtle">
                <th className="py-3 px-4 md:px-6 font-medium">資產標的</th>
                <th className="py-3 px-3 font-medium text-right">即時報價</th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    onClick={() => handleSort('dayChange')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer btn-press"
                  >
                    今日漲跌 {renderSortIcon('dayChange')}
                  </button>
                </th>
                {!compact && (
                  <th className="py-3 px-3 font-medium text-center hidden lg:table-cell">7日趨勢</th>
                )}
                <th className="py-3 px-3 font-medium text-right">持有數量</th>
                <th className="py-3 px-3 font-medium text-right hidden lg:table-cell">平均成本</th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    onClick={() => handleSort('marketValue')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer btn-press"
                  >
                    現值 {renderSortIcon('marketValue')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    onClick={() => handleSort('pnl')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer btn-press"
                  >
                    未實現損益 {renderSortIcon('pnl')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right hidden xl:table-cell">
                  <button
                    onClick={() => handleSort('weight')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer btn-press"
                  >
                    佔比 {renderSortIcon('weight')}
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right">操作</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-hairline/70 text-[13px]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-ink-subtle">
                    沒有符合條件的資產持倉，請點擊右上角「新增資產」建立部位。
                  </td>
                </tr>
              ) : (
                <AnimatePresence initial={false}>
                  {filtered.map((h) => {
                    const tick = directions[h.quoteKey];
                    const flashClass =
                      tick?.dir === 'up'
                        ? 'animate-flash-up'
                        : tick?.dir === 'down'
                          ? 'animate-flash-down'
                          : '';
                    const isDayUp = h.dayChangePercent >= 0;
                    const isPnlUp = h.unrealizedPnlDisplay >= 0;
                    const displayUnitPrice = toDisplay(h.livePrice, h.quote_currency);
                    const nativeCostCurrency = getNativeCostCurrency(h);

                    return (
                      <motion.tr
                        key={h.quoteKey}
                        layout
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0, x: -24 }}
                        transition={SPRING_SORT}
                        onClick={() => onSelectHolding(h)}
                        className="hover:bg-surface-2 transition-colors cursor-pointer group"
                      >
                        <td className="py-3.5 px-4 md:px-6">
                          <div className="flex items-center gap-3">
                            <AssetAvatar
                              logoUrl={h.logo_url}
                              symbol={h.symbol}
                              categoryId={h.category_id}
                              currency={h.quote_currency}
                              color={h.categoryColor}
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-ink truncate">
                                  {h.display_name}
                                </span>
                                {h.isLiveStream && (
                                  <span
                                    className="text-[10px] px-1.5 py-0.2 rounded font-mono-num"
                                    style={{
                                      color: 'var(--market-up)',
                                      backgroundColor: 'var(--market-up-bg)',
                                    }}
                                  >
                                    WS
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-ink-subtle font-mono-num">
                                <span>{h.symbol}</span>
                                <span>·</span>
                                <span>{h.categoryName}</span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td
                          key={`${h.id}-px-${tick?.seq ?? 0}`}
                          className={`py-3.5 px-3 text-right font-mono-num text-ink ${flashClass}`}
                        >
                          {formatUnitPrice(displayUnitPrice, currency)}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-num">
                          <span
                            className="inline-block px-2 py-0.5 rounded-full text-[12px]"
                            style={{
                              color: isDayUp ? 'var(--market-up)' : 'var(--market-down)',
                              backgroundColor: isDayUp
                                ? 'var(--market-up-bg)'
                                : 'var(--market-down-bg)',
                            }}
                          >
                            {formatPercent(h.dayChangePercent)}
                          </span>
                        </td>

                        {!compact && (
                          <td className="py-3.5 px-3 hidden lg:table-cell">
                            <div className="flex justify-center">
                              <Sparkline
                                data={h.sparkline}
                                isPositive={
                                  h.sparkline.length >= 2
                                    ? h.sparkline[h.sparkline.length - 1] >= h.sparkline[0]
                                    : isDayUp
                                }
                              />
                            </div>
                          </td>
                        )}

                        <td className="py-3.5 px-3 text-right font-mono-num text-ink-muted">
                          {hideAmounts ? MASK_SHORT : formatQuantity(h.quantity)}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-num text-ink-subtle hidden lg:table-cell">
                          {hideAmounts
                            ? MASK_AMOUNT
                            : formatUnitPrice(h.avg_cost, nativeCostCurrency)}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-num font-medium text-ink">
                          {hideAmounts ? MASK_AMOUNT : formatMoney(h.marketValueDisplay, currency)}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-num">
                          <div style={{ color: isPnlUp ? 'var(--market-up)' : 'var(--market-down)' }}>
                            {hideAmounts
                              ? MASK_AMOUNT
                              : formatMoney(h.unrealizedPnlDisplay, currency, { showSign: true })}
                          </div>
                          <div
                            className="text-[11px]"
                            style={{ color: isPnlUp ? 'var(--market-up)' : 'var(--market-down)' }}
                          >
                            {formatPercent(h.unrealizedPnlPercent)}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono-num text-ink-subtle hidden xl:table-cell">
                          {h.weightPercent.toFixed(1)}%
                        </td>

                        <td
                          className="py-3.5 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                            <ExpandingButton
                              onClick={() => onEditHolding(h)}
                              title="編輯持倉與成本"
                              label="編輯"
                              icon={<Pencil className="w-3.5 h-3.5" />}
                              className="px-2 py-1.5 rounded-full hover:bg-surface-3 text-ink-subtle hover:text-ink text-[11.5px] cursor-pointer"
                            />
                            <ExpandingButton
                              onClick={() => onDeleteHolding(h.id)}
                              title="刪除持倉（可於 6 秒內復原）"
                              label="刪除"
                              icon={<Trash2 className="w-3.5 h-3.5" />}
                              className="px-2 py-1.5 rounded-full hover:bg-[var(--market-down-bg)] text-ink-subtle hover:text-[var(--market-down)] text-[11.5px] cursor-pointer"
                            />
                          </div>
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              )}
            </tbody>
          </table>
        </div>
      </LayoutGroup>
    </SpotlightCard>
  );
};
