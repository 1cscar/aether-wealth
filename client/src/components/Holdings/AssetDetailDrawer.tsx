import React, { useEffect, useMemo, useState } from 'react';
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
import { ArrowDownRight, ArrowUpRight, Pencil, PlusCircle, X } from 'lucide-react';
import { MASK_AMOUNT, MASK_SHORT, usePrivacy } from '../../contexts/PrivacyContext';
import {
  CurrencyCode,
  EnrichedHolding,
  HistoricalPoint,
  HistoryRange,
  RuntimeMode,
  ThemeMode,
  Transaction,
} from '../../types';
import { cloudClient } from '../../sync/cloudClient';
import {
  formatMoney,
  formatPercent,
  formatQuantity,
  formatRelativeTime,
  formatUnitPrice,
} from '../../utils/format';
import { getChartTheme } from '../../utils/theme';
import { getHoldingLastTxDate, getTodayDateStr } from '../../utils/portfolioTimeline';
import { AssetAvatar } from '../Common/AssetAvatar';

interface AssetDetailDrawerProps {
  holding: EnrichedHolding | null;
  currency: CurrencyCode;
  theme: ThemeMode;
  runtimeMode: RuntimeMode;
  transactions: Transaction[];
  onClose: () => void;
  onEdit: (holding: EnrichedHolding) => void;
  onAddTransaction: (payload: {
    holding_id: number;
    tx_type: 'buy' | 'sell';
    quantity: number;
    unit_price: number;
    currency: CurrencyCode;
    tx_date?: string;
    note: string;
  }) => Promise<void>;
}

const RANGES: HistoryRange[] = ['1D', '1W', '1M', '3M', '1Y', 'ALL'];

export const AssetDetailDrawer: React.FC<AssetDetailDrawerProps> = ({
  holding,
  currency,
  theme,
  runtimeMode,
  transactions,
  onClose,
  onEdit,
  onAddTransaction,
}) => {
  const [range, setRange] = useState<HistoryRange>('1M');
  const [points, setPoints] = useState<HistoricalPoint[]>([]);
  const [loadingChart, setLoadingChart] = useState(false);

  const [tradeMode, setTradeMode] = useState<'buy' | 'sell' | null>(null);
  const [tradeQty, setTradeQty] = useState('');
  const [tradePrice, setTradePrice] = useState('');
  const [tradeDate, setTradeDate] = useState(() => getTodayDateStr());
  const [tradeNote, setTradeNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { hideAmounts } = usePrivacy();

  const ct = getChartTheme(theme);

  useEffect(() => {
    if (!holding) return;
    setTradeMode(null);
    setTradePrice(String(holding.livePrice));
    setTradeDate(getTodayDateStr());
  }, [holding?.id]);

  useEffect(() => {
    if (!holding || holding.category_id === 'cash') {
      setPoints([]);
      return;
    }
    let cancelled = false;
    setLoadingChart(true);

    if (runtimeMode === 'cloud') {
      cloudClient.fetchAssetHistoryCloud(holding.symbol, holding.category_id, range).then((pts) => {
        if (!cancelled) {
          setPoints(pts);
          setLoadingChart(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    fetch(
      `/api/market/history?symbol=${encodeURIComponent(holding.symbol)}&category=${encodeURIComponent(holding.category_id)}&market=${encodeURIComponent(holding.market)}&range=${range}`,
    )
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) {
          setPoints(d.points || []);
          setLoadingChart(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingChart(false);
      });
    return () => {
      cancelled = true;
    };
  }, [holding?.id, holding?.symbol, holding?.category_id, holding?.market, range, runtimeMode]);

  const livePriceVal = holding?.livePrice ?? 0;
  const chartPoints = useMemo(() => {
    if (points.length === 0) return [];
    if (!(livePriceVal > 0)) return points;
    const copy = points.slice(0, -1);
    const last = points[points.length - 1];
    copy.push({
      ...last,
      close: livePriceVal,
      label: range === '1D' ? '即時' : last.label,
    });
    return copy;
  }, [points, livePriceVal, range]);

  if (!holding) return null;

  const isPnlUp = holding.unrealizedPnlDisplay >= 0;
  const isDayUp = holding.dayChangePercent >= 0;
  const nativeCostCurrency: CurrencyCode =
    holding.category_id === 'us_stock'
      ? 'USD'
      : holding.category_id === 'crypto'
        ? 'USDT'
        : holding.quote_currency;
  const holdingTxs = transactions.filter(
    (t) => t.holding_id === holding.id || t.symbol === holding.symbol,
  );

  const allYValues = hideAmounts
    ? [...chartPoints.map((p) => p.close), holding.livePrice]
    : [...chartPoints.map((p) => p.close), holding.avg_cost, holding.livePrice];
  const minY = Math.min(...allYValues) * 0.98;
  const maxY = Math.max(...allYValues) * 1.02;

  const handleSubmitTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tradeMode) return;
    const qty = Number(tradeQty);
    const px = Number(tradePrice);
    if (!(qty > 0) || !(px >= 0)) return;
    setSubmitting(true);
    try {
      await onAddTransaction({
        holding_id: holding.id,
        tx_type: tradeMode,
        quantity: qty,
        unit_price: px,
        currency: holding.quote_currency,
        tx_date: tradeDate,
        note: tradeNote || (tradeMode === 'buy' ? '加碼買入' : '減碼賣出'),
      });
      setTradeMode(null);
      setTradeQty('');
      setTradeNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[var(--bg-scrim)] backdrop-blur-xs">
      <div className="w-full sm:max-w-xl bg-surface-1 border-l border-hairline h-full overflow-y-auto flex flex-col pb-[env(safe-area-inset-bottom)]">
        {/* Top Drawer Header */}
        <div className="sticky top-0 z-10 px-5 md:px-6 py-4 bg-surface-1/95 backdrop-blur-md border-b border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AssetAvatar
              logoUrl={holding.logo_url}
              symbol={holding.symbol}
              categoryId={holding.category_id}
              currency={holding.quote_currency}
              color={holding.categoryColor}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[16px] md:text-[17px] font-semibold text-ink truncate">
                  {holding.display_name}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono-num bg-surface-3 text-ink-muted border border-hairline-strong shrink-0">
                  {holding.symbol}
                </span>
              </div>
              <div className="text-[11.5px] text-ink-subtle mt-0.5 truncate">
                {holding.categoryName} · 來源 {holding.provider.toUpperCase()} · 上次交易{' '}
                {getHoldingLastTxDate(holding, transactions)} ·{' '}
                {formatRelativeTime(holding.quoteUpdatedAt)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => onEdit(holding)}
              className="px-3 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">編輯成本</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-full hover:bg-surface-3 text-ink-subtle hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 md:p-6 space-y-5">
          {/* Price Header */}
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-ink-subtle">
                即時市價 ({holding.quote_currency})
              </div>
              <div className="text-[28px] md:text-[32px] font-mono-num font-semibold text-ink mt-1">
                {formatUnitPrice(holding.livePrice, holding.quote_currency)}
              </div>
            </div>
            <div
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[12.5px] font-mono-num"
              style={{
                color: isDayUp ? 'var(--market-up)' : 'var(--market-down)',
                backgroundColor: isDayUp ? 'var(--market-up-bg)' : 'var(--market-down-bg)',
              }}
            >
              {isDayUp ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
              {formatPercent(holding.dayChangePercent)} 今日
            </div>
          </div>

          {/* Chart with Avg Cost Reference Line */}
          {holding.category_id !== 'cash' && (
            <div className="p-4 rounded-xl bg-canvas border border-hairline">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-[12px] text-ink-subtle">
                  歷史走勢
                  {!hideAmounts && (
                    <>
                      {' '}
                      vs <span className="text-amber-500">橘線持倉均價</span> (
                      {formatUnitPrice(holding.avg_cost, nativeCostCurrency)})
                    </>
                  )}
                </span>
                <div className="flex items-center gap-1">
                  {RANGES.map((r) => (
                    <button
                      key={r}
                      onClick={() => setRange(r)}
                      className={`px-2 py-0.5 rounded-full text-[11px] font-mono-num cursor-pointer ${
                        range === r ? 'bg-accent text-white' : 'text-ink-subtle hover:text-ink'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-[200px]">
                {loadingChart ? (
                  <div className="h-full flex items-center justify-center text-[12px] text-ink-subtle">
                    載入走勢圖中...
                  </div>
                ) : chartPoints.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[12px] text-ink-subtle">
                    暫無歷史價格數據
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartPoints} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="assetDetailGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={ct.accent} stopOpacity={0.32} />
                          <stop offset="100%" stopColor={ct.accent} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke={ct.grid} strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: ct.axisTick, fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={24}
                      />
                      <YAxis
                        domain={[minY, maxY]}
                        tick={{ fill: ct.axisTick, fontSize: 10, fontFamily: 'JetBrains Mono' }}
                        axisLine={false}
                        tickLine={false}
                        width={60}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: ct.tooltipBg,
                          border: `1px solid ${ct.tooltipBorder}`,
                          borderRadius: '8px',
                          fontSize: '12px',
                          color: ct.tooltipText,
                        }}
                        itemStyle={{ color: ct.tooltipText }}
                        labelStyle={{ color: ct.tooltipText, fontWeight: 600, marginBottom: 4 }}
                        formatter={(v: number) => [
                          formatUnitPrice(v, holding.quote_currency),
                          '價格',
                        ]}
                      />
                      {!hideAmounts && (
                        <ReferenceLine y={holding.avg_cost} stroke="#f59e0b" strokeDasharray="4 4" />
                      )}
                      <Area
                        type="monotone"
                        dataKey="close"
                        stroke={ct.accent}
                        strokeWidth={2}
                        fill="url(#assetDetailGrad)"
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          )}

          {/* Position Summary Grid */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-surface-2 border border-hairline">
              <div className="text-[11px] text-ink-subtle">持有數量</div>
              <div className="text-[16px] md:text-[17px] font-mono-num font-medium text-ink mt-1">
                {hideAmounts ? MASK_SHORT : formatQuantity(holding.quantity)}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-surface-2 border border-hairline">
              <div className="text-[11px] text-ink-subtle">持倉均價 ({nativeCostCurrency})</div>
              <div className="text-[16px] md:text-[17px] font-mono-num font-medium text-ink mt-1">
                {hideAmounts ? MASK_AMOUNT : formatUnitPrice(holding.avg_cost, nativeCostCurrency)}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-surface-2 border border-hairline">
              <div className="text-[11px] text-ink-subtle">持倉現值 ({currency})</div>
              <div className="text-[16px] md:text-[17px] font-mono-num font-medium text-ink mt-1">
                {hideAmounts ? MASK_AMOUNT : formatMoney(holding.marketValueDisplay, currency)}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-surface-2 border border-hairline">
              <div className="text-[11px] text-ink-subtle">未實現損益 ({currency})</div>
              <div
                className="text-[16px] md:text-[17px] font-mono-num font-medium mt-1"
                style={{ color: isPnlUp ? 'var(--market-up)' : 'var(--market-down)' }}
              >
                {hideAmounts
                  ? MASK_AMOUNT
                  : formatMoney(holding.unrealizedPnlDisplay, currency, { showSign: true })}{' '}
                <span className="text-[12px]">({formatPercent(holding.unrealizedPnlPercent)})</span>
              </div>
            </div>
          </div>

          {/* Quick Trade Action */}
          <div className="p-4 rounded-xl bg-surface-2 border border-hairline space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-ink">快速記錄加碼 / 減碼</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setTradeMode('buy');
                    setTradePrice(String(holding.livePrice));
                  }}
                  className="px-3 py-1 rounded-full text-[12px] bg-accent-soft text-accent border border-accent/35 hover:opacity-90 cursor-pointer flex items-center gap-1"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> 加碼買入
                </button>
                <button
                  onClick={() => {
                    setTradeMode('sell');
                    setTradePrice(String(holding.livePrice));
                  }}
                  className="px-3 py-1 rounded-full text-[12px] bg-surface-3 text-ink-muted border border-hairline-strong hover:text-ink cursor-pointer"
                >
                  減碼賣出
                </button>
              </div>
            </div>

            {tradeMode && (
              <form onSubmit={handleSubmitTrade} className="pt-2 border-t border-hairline space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">
                      {tradeMode === 'buy' ? '買入數量' : '賣出數量'}
                    </label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={tradeQty}
                      onChange={(e) => setTradeQty(e.target.value)}
                      placeholder="例如 10"
                      className="w-full px-3 py-1.5 rounded-lg bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">
                      成交單價 ({holding.quote_currency})
                    </label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={tradePrice}
                      onChange={(e) => setTradePrice(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-ink-subtle mb-1">交易日期</label>
                    <input
                      type="date"
                      required
                      value={tradeDate}
                      onChange={(e) => setTradeDate(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={tradeNote}
                  onChange={(e) => setTradeNote(e.target.value)}
                  placeholder="備註（選填，系統將自動重算持倉均價）"
                  className="w-full px-3 py-1.5 rounded-lg bg-canvas border border-hairline focus:border-accent outline-none text-[12.5px] text-ink"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setTradeMode(null)}
                    className="px-3 py-1.5 rounded-lg text-[12px] text-ink-subtle hover:text-ink cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[12px] font-medium cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? '儲存中...' : `確認${tradeMode === 'buy' ? '買入' : '賣出'}`}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Holding Transactions */}
          <div>
            <h4 className="text-[13px] font-medium text-ink-muted mb-2.5">相關交易紀錄</h4>
            {holdingTxs.length === 0 ? (
              <p className="text-[12px] text-ink-tertiary">尚無此標的交易紀錄</p>
            ) : (
              <div className="space-y-2">
                {holdingTxs.map((tx) => (
                  <div
                    key={tx.id}
                    className="p-3 rounded-xl bg-surface-2 border border-hairline flex items-center justify-between text-[12px]"
                  >
                    <div>
                      <span className="font-medium text-ink uppercase mr-2">{tx.tx_type}</span>
                      <span className="text-ink-subtle">{tx.tx_date}</span>
                      {tx.note && <div className="text-[11px] text-ink-tertiary mt-0.5">{tx.note}</div>}
                    </div>
                    <div className="text-right font-mono-num">
                      <div className="text-ink">
                        {hideAmounts ? MASK_SHORT : formatQuantity(tx.quantity)} @{' '}
                        {hideAmounts ? MASK_AMOUNT : formatUnitPrice(tx.unit_price, tx.currency)}
                      </div>
                      <div className="text-[11px] text-ink-subtle">
                        總計 {hideAmounts ? MASK_AMOUNT : formatMoney(tx.total_amount, tx.currency)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
