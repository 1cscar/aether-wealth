import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Pencil, Search, Trash2 } from 'lucide-react';
import { PriceDirection } from '../../hooks/useQuoteStream';
import { AssetCategory, CurrencyCode, EnrichedHolding } from '../../types';
import {
  formatMoney,
  formatPercent,
  formatQuantity,
  formatUnitPrice,
} from '../../utils/format';
import { AssetAvatar } from '../Common/AssetAvatar';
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

  return (
    <div className="surface-card overflow-hidden">
      {/* Header & Filter Bar */}
      <div className="p-3.5 md:px-6 md:py-4 border-b border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
          <button
            onClick={() => onSelectCategory('all')}
            className={`px-3 py-1.5 rounded-full text-[12px] shrink-0 transition-colors cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-accent text-white font-medium'
                : 'bg-surface-2 text-ink-subtle hover:text-ink-muted border border-hairline'
            }`}
          >
            全部 ({holdings.length})
          </button>
          {categories.map((cat) => {
            const count = holdings.filter((h) => h.category_id === cat.id).length;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => onSelectCategory(cat.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-surface-3 text-ink border border-hairline-strong font-medium'
                    : 'bg-surface-2 text-ink-subtle hover:text-ink-muted border border-hairline'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cat.color }} />
                <span>{cat.name}</span>
                <span className="text-[11px] opacity-70">{count}</span>
              </button>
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

      {/* Mobile Card List (< md) */}
      <div className="md:hidden divide-y divide-hairline">
        {filtered.length === 0 ? (
          <div className="py-10 px-4 text-center text-[13px] text-ink-subtle">
            沒有符合條件的資產持倉，請點擊右上角「+」建立部位。
          </div>
        ) : (
          filtered.map((h) => {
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
              <div
                key={h.id}
                onClick={() => onSelectHolding(h)}
                className="p-4 active:bg-surface-2 transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AssetAvatar
                      logoUrl={h.logo_url}
                      symbol={h.symbol}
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
                        {h.symbol} · {formatQuantity(h.quantity)} 單位 · 均價{' '}
                        {formatUnitPrice(h.avg_cost, nativeCostCurrency)}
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
                      {formatMoney(h.marketValueDisplay, currency)}
                    </span>
                    <span className="text-ink-tertiary font-mono-num ml-1.5">
                      ({h.weightPercent.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className="font-mono-num font-medium"
                      style={{ color: isPnlUp ? 'var(--market-up)' : 'var(--market-down)' }}
                    >
                      {formatMoney(h.unrealizedPnlDisplay, currency, { showSign: true })} (
                      {formatPercent(h.unrealizedPnlPercent)})
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditHolding(h);
                      }}
                      className="p-1 rounded-md text-ink-subtle hover:text-ink"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Tablet / Desktop Table (md+) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-hairline bg-surface-2/60 text-[11px] uppercase tracking-[0.05em] text-ink-subtle">
              <th className="py-3 px-4 md:px-6 font-medium">資產標的</th>
              <th className="py-3 px-3 font-medium text-right">即時報價</th>
              <th className="py-3 px-3 font-medium text-right">
                <button
                  onClick={() => handleSort('dayChange')}
                  className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                >
                  今日漲跌 <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              {!compact && <th className="py-3 px-3 font-medium text-center hidden lg:table-cell">7日趨勢</th>}
              <th className="py-3 px-3 font-medium text-right">持有數量</th>
              <th className="py-3 px-3 font-medium text-right hidden lg:table-cell">平均成本</th>
              <th className="py-3 px-3 font-medium text-right">
                <button
                  onClick={() => handleSort('marketValue')}
                  className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                >
                  現值 <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-3 font-medium text-right">
                <button
                  onClick={() => handleSort('pnl')}
                  className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                >
                  未實現損益 <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-3 font-medium text-right hidden xl:table-cell">
                <button
                  onClick={() => handleSort('weight')}
                  className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                >
                  佔比 <ArrowUpDown className="w-3 h-3" />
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
              filtered.map((h) => {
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
                  <tr
                    key={h.id}
                    onClick={() => onSelectHolding(h)}
                    className="hover:bg-surface-2 transition-colors cursor-pointer group"
                  >
                    <td className="py-3.5 px-4 md:px-6">
                      <div className="flex items-center gap-3">
                        <AssetAvatar
                          logoUrl={h.logo_url}
                          symbol={h.symbol}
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
                          backgroundColor: isDayUp ? 'var(--market-up-bg)' : 'var(--market-down-bg)',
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
                      {formatQuantity(h.quantity)}
                    </td>

                    <td className="py-3.5 px-3 text-right font-mono-num text-ink-subtle hidden lg:table-cell">
                      {formatUnitPrice(h.avg_cost, nativeCostCurrency)}
                    </td>

                    <td className="py-3.5 px-3 text-right font-mono-num font-medium text-ink">
                      {formatMoney(h.marketValueDisplay, currency)}
                    </td>

                    <td className="py-3.5 px-3 text-right font-mono-num">
                      <div style={{ color: isPnlUp ? 'var(--market-up)' : 'var(--market-down)' }}>
                        {formatMoney(h.unrealizedPnlDisplay, currency, { showSign: true })}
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
                      <div className="inline-flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => onEditHolding(h)}
                          title="編輯持倉與成本"
                          className="p-1.5 rounded-md hover:bg-surface-3 text-ink-subtle hover:text-ink cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`確定要刪除 ${h.display_name} (${h.symbol}) 持倉嗎？`)) {
                              onDeleteHolding(h.id);
                            }
                          }}
                          title="刪除持倉"
                          className="p-1.5 rounded-md hover:bg-[var(--market-down-bg)] text-ink-subtle hover:text-[var(--market-down)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
