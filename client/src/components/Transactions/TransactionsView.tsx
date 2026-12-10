import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Trash2 } from 'lucide-react';
import { MASK_AMOUNT, MASK_SHORT, usePrivacy } from '../../contexts/PrivacyContext';
import { CurrencyCode, EnrichedHolding, Transaction, TxType } from '../../types';
import { formatMoney, formatQuantity, formatUnitPrice } from '../../utils/format';
import { AssetAvatar } from '../Common/AssetAvatar';
import { MotionButton, SPRING_SNAPPY, SpotlightCard } from '../Motion/MotionPrimitives';

interface TransactionsViewProps {
  transactions: Transaction[];
  holdings: EnrichedHolding[];
  onAddTransaction: (payload: {
    holding_id?: number | null;
    tx_type: TxType;
    symbol?: string | null;
    category_id?: string | null;
    quantity?: number;
    unit_price?: number;
    fee?: number;
    total_amount?: number;
    currency: CurrencyCode;
    note?: string;
    tx_date?: string;
  }) => Promise<void>;
  onDeleteTransaction: (id: number) => Promise<void>;
}

const TX_BADGE: Record<string, { label: string; color: string }> = {
  buy: { label: '買入', color: '#5e6ad2' },
  sell: { label: '賣出', color: '#f59e0b' },
  dividend: { label: '股利', color: 'var(--market-up)' },
};

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  holdings,
  onAddTransaction,
  onDeleteTransaction,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'buy' | 'sell' | 'dividend'>('all');
  const [showForm, setShowForm] = useState(false);
  const { hideAmounts } = usePrivacy();

  const [holdingId, setHoldingId] = useState<string>(holdings[0]?.id ? String(holdings[0].id) : '');
  const [txType, setTxType] = useState<'buy' | 'sell' | 'dividend'>('buy');
  const [quantity, setQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [fee, setFee] = useState('0');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const investTxs = transactions
    .filter((t) => ['buy', 'sell', 'dividend'].includes(t.tx_type))
    .filter((t) => filterType === 'all' || t.tx_type === filterType);

  const holdingMap = new Map(holdings.map((h) => [h.symbol, h]));
  const selectedHolding = holdings.find((h) => String(h.id) === holdingId) || holdings[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHolding) return;
    setSubmitting(true);
    try {
      const qty = Number(quantity || 0);
      const px = Number(unitPrice || 0);
      const feeNum = Number(fee || 0);
      await onAddTransaction({
        holding_id: selectedHolding.id,
        tx_type: txType,
        symbol: selectedHolding.symbol,
        category_id: selectedHolding.category_id,
        quantity: txType === 'dividend' ? 0 : qty,
        unit_price: px,
        fee: feeNum,
        total_amount: txType === 'dividend' ? px : qty * px + (txType === 'buy' ? feeNum : -feeNum),
        currency: selectedHolding.quote_currency,
        tx_date: txDate,
        note,
      });
      setShowForm(false);
      setQuantity('');
      setNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <SpotlightCard className="p-4 md:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(['all', 'buy', 'sell', 'dividend'] as const).map((t) => {
            const active = filterType === t;
            return (
              <motion.button
                key={t}
                whileTap={{ scale: 0.95 }}
                transition={SPRING_SNAPPY}
                onClick={() => setFilterType(t)}
                className={`relative px-3 py-1.5 rounded-full text-[12px] shrink-0 cursor-pointer ${
                  active
                    ? 'text-white font-medium'
                    : 'bg-surface-2 text-ink-subtle border border-hairline hover:text-ink'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="tx-filter-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-full bg-accent"
                  />
                )}
                <span className="relative z-10">
                  {t === 'all' ? '全部交易' : TX_BADGE[t].label}
                </span>
              </motion.button>
            );
          })}
        </div>

        <MotionButton
          onClick={() => {
            if (!holdingId && holdings[0]) setHoldingId(String(holdings[0].id));
            if (selectedHolding && !unitPrice) setUnitPrice(String(selectedHolding.livePrice));
            setShowForm(!showForm);
          }}
          className="px-3.5 py-1.5 rounded-full bg-surface-3 hover:bg-surface-2 border border-hairline-strong text-[12.5px] text-ink flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" /> 新增交易紀錄
        </MotionButton>
      </SpotlightCard>

      {showForm && holdings.length > 0 && (
        <form onSubmit={handleSubmit} className="surface-card p-5 space-y-4">
          <div className="text-[14px] font-medium text-ink">
            新增買賣 / 股利紀錄（買賣將自動重算持倉均價與數量）
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] text-ink-subtle mb-1">持倉標的</label>
              <select
                value={holdingId || String(holdings[0]?.id || '')}
                onChange={(e) => {
                  setHoldingId(e.target.value);
                  const h = holdings.find((x) => String(x.id) === e.target.value);
                  if (h) setUnitPrice(String(h.livePrice));
                }}
                className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] text-ink"
              >
                {holdings.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.symbol} · {h.display_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-ink-subtle mb-1">類型</label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as 'buy' | 'sell' | 'dividend')}
                className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] text-ink"
              >
                <option value="buy">買入 (Buy)</option>
                <option value="sell">賣出 (Sell)</option>
                <option value="dividend">股利 (Dividend)</option>
              </select>
            </div>
            {txType !== 'dividend' && (
              <div>
                <label className="block text-[11px] text-ink-subtle mb-1">數量</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] font-mono-num text-ink"
                />
              </div>
            )}
            <div>
              <label className="block text-[11px] text-ink-subtle mb-1">
                {txType === 'dividend'
                  ? `配息金額 (${selectedHolding?.quote_currency || 'TWD'})`
                  : `成交單價 (${selectedHolding?.quote_currency || 'TWD'})`}
              </label>
              <input
                type="number"
                step="any"
                required
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] font-mono-num text-ink"
              />
            </div>
            <div>
              <label className="block text-[11px] text-ink-subtle mb-1">日期</label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] font-mono-num text-ink"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="number"
              step="any"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              placeholder="手續費"
              className="w-32 px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] font-mono-num text-ink"
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="交易備註..."
              className="flex-1 min-w-48 px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] text-ink"
            />
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium cursor-pointer"
            >
              {submitting ? '記錄中...' : '儲存交易'}
            </button>
          </div>
        </form>
      )}

      <div className="surface-card overflow-hidden">
        {/* Mobile card list */}
        <div className="md:hidden divide-y divide-hairline">
          {investTxs.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-ink-subtle">尚無投資交易紀錄</div>
          ) : (
            investTxs.map((tx) => {
              const badge = TX_BADGE[tx.tx_type] || { label: tx.tx_type, color: '#8a8f98' };
              const matched = tx.symbol ? holdingMap.get(tx.symbol) : undefined;
              return (
                <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AssetAvatar
                      logoUrl={matched?.logo_url}
                      symbol={tx.symbol || '?'}
                      categoryId={tx.category_id || matched?.category_id}
                      currency={tx.currency}
                      color={badge.color}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-semibold text-ink text-[13.5px]">
                          {tx.symbol || '—'}
                        </span>
                        <span
                          className="px-2 py-0.2 rounded-full text-[10.5px] font-medium"
                          style={{ color: badge.color, backgroundColor: `${badge.color}20` }}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-subtle mt-0.5 truncate">
                        {tx.tx_date} {tx.note ? `· ${tx.note}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-[13px] font-medium text-ink">
                      {hideAmounts ? MASK_AMOUNT : formatMoney(tx.total_amount, tx.currency)}
                    </div>
                    {tx.quantity > 0 && (
                      <div className="text-[11px] text-ink-subtle">
                        {hideAmounts ? MASK_SHORT : formatQuantity(tx.quantity)} @{' '}
                        {hideAmounts ? MASK_AMOUNT : formatUnitPrice(tx.unit_price, tx.currency)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-hairline bg-surface-2/60 text-[11px] uppercase tracking-[0.05em] text-ink-subtle">
                <th className="py-3 px-5 font-medium">日期</th>
                <th className="py-3 px-3 font-medium">類型</th>
                <th className="py-3 px-3 font-medium">標的</th>
                <th className="py-3 px-3 font-medium text-right">數量</th>
                <th className="py-3 px-3 font-medium text-right">單價</th>
                <th className="py-3 px-3 font-medium text-right">總金額</th>
                <th className="py-3 px-4 font-medium">備註</th>
                <th className="py-3 px-4 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline/70 text-[13px]">
              {investTxs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-ink-subtle">
                    尚無投資交易紀錄
                  </td>
                </tr>
              ) : (
                investTxs.map((tx) => {
                  const badge = TX_BADGE[tx.tx_type] || { label: tx.tx_type, color: '#8a8f98' };
                  const matched = tx.symbol ? holdingMap.get(tx.symbol) : undefined;
                  return (
                    <tr key={tx.id} className="hover:bg-surface-2">
                      <td className="py-3 px-5 font-mono-num text-ink-subtle">{tx.tx_date}</td>
                      <td className="py-3 px-3">
                        <span
                          className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                          style={{
                            color: badge.color,
                            backgroundColor: `${badge.color}20`,
                          }}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 font-mono-num font-medium text-ink">
                          <AssetAvatar
                            logoUrl={matched?.logo_url}
                            symbol={tx.symbol || '?'}
                            categoryId={tx.category_id || matched?.category_id}
                            currency={tx.currency}
                            color={badge.color}
                            size="sm"
                          />
                          <span>{tx.symbol || '—'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-ink-muted">
                        {tx.quantity > 0
                          ? hideAmounts
                            ? MASK_SHORT
                            : formatQuantity(tx.quantity)
                          : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-ink-subtle">
                        {tx.unit_price > 0
                          ? hideAmounts
                            ? MASK_AMOUNT
                            : formatUnitPrice(tx.unit_price, tx.currency)
                          : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-num text-ink">
                        {hideAmounts ? MASK_AMOUNT : formatMoney(tx.total_amount, tx.currency)}
                      </td>
                      <td className="py-3 px-4 text-ink-subtle text-[12px]">{tx.note || '—'}</td>
                      <td className="py-3 px-4 text-right">
                        <MotionButton
                          onClick={() => onDeleteTransaction(tx.id)}
                          title="刪除交易紀錄（可復原）"
                          className="p-1.5 rounded hover:bg-[var(--market-down-bg)] text-ink-subtle hover:text-[var(--market-down)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </MotionButton>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
