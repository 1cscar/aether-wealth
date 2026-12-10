import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CalendarClock, CheckCircle2, Coins, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { MASK_AMOUNT, MASK_SHORT, usePrivacy } from '../../contexts/PrivacyContext';
import { cloudClient } from '../../sync/cloudClient';
import {
  CurrencyCode,
  EnrichedHolding,
  HoldingDividendEstimate,
  Transaction,
  TxType,
} from '../../types';
import { formatMoney, formatQuantity, formatUnitPrice } from '../../utils/format';
import { AssetAvatar } from '../Common/AssetAvatar';
import { MotionButton, SPRING_SNAPPY, SpotlightCard } from '../Motion/MotionPrimitives';

interface TransactionsViewProps {
  transactions: Transaction[];
  holdings: EnrichedHolding[];
  displayCurrency: CurrencyCode;
  fxRate: number;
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
  buy: { label: '買入', color: '#3264ff' },
  sell: { label: '賣出', color: '#f59e0b' },
  dividend: { label: '股利', color: 'var(--market-up)' },
};

function formatDateYmd(ms: number | null): string {
  if (!ms) return '待公告';
  const d = new Date(ms);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

function formatCountdown(targetMs: number | null, nowMs: number): string {
  if (!targetMs) return '待公告日程';
  const targetDate = new Date(targetMs);
  const nowDate = new Date(nowMs);
  const sameDay =
    targetDate.getFullYear() === nowDate.getFullYear() &&
    targetDate.getMonth() === nowDate.getMonth() &&
    targetDate.getDate() === nowDate.getDate();
  if (sameDay) return '今日除息！';
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) return '已進入除息計算';
  const days = Math.floor(diffSec / 86400);
  const hrs = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `剩餘 ${days} 天 ${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  holdings,
  displayCurrency,
  fxRate,
  onAddTransaction,
  onDeleteTransaction,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'buy' | 'sell' | 'dividend'>('all');
  const [showForm, setShowForm] = useState(false);
  const { hideAmounts } = usePrivacy();

  // Form states
  const [holdingId, setHoldingId] = useState<string>(holdings[0]?.id ? String(holdings[0].id) : '');
  const [txType, setTxType] = useState<'buy' | 'sell' | 'dividend'>('buy');
  const [quantity, setQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [fee, setFee] = useState('0');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Live 1-second Dividend Auto-Estimator states
  const [dividends, setDividends] = useState<HoldingDividendEstimate[]>([]);
  const [divLoading, setDivLoading] = useState(false);
  const [divLastUpdatedAt, setDivLastUpdatedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [recordingKey, setRecordingKey] = useState<string | null>(null);
  const [recordedKey, setRecordedKey] = useState<string | null>(null);

  // Tick every 1 second for live ex-dividend countdown & real-time status
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const holdingDivSig = useMemo(
    () => holdings.map((h) => `${h.quoteKey}:${h.quantity}:${h.avg_cost}`).join('|'),
    [holdings],
  );

  const loadDividends = useCallback(async () => {
    if (holdings.length === 0) {
      setDividends([]);
      return;
    }
    setDivLoading(true);
    try {
      const list = await cloudClient.fetchHoldingsDividendsCloud(holdings);
      setDividends(list);
      setDivLastUpdatedAt(Date.now());
    } finally {
      setDivLoading(false);
    }
  }, [holdingDivSig, holdings.length]);

  useEffect(() => {
    loadDividends();
    const refreshTimer = window.setInterval(loadDividends, 60_000);
    return () => window.clearInterval(refreshTimer);
  }, [loadDividends]);

  // Also recompute payout immediately if holdings quantity/price changes in memory
  const liveDividendList = useMemo(() => {
    const byKey = new Map(holdings.map((h) => [h.quoteKey, h]));
    return dividends.map((d) => {
      const h = byKey.get(d.quoteKey);
      if (!h) return d;
      const qty = h.quantity;
      const livePx = h.livePrice > 0 ? h.livePrice : d.livePrice;
      const annualDps =
        d.annualDividendPerShare > 0
          ? d.annualDividendPerShare
          : d.dividendPerShare * Math.max(1, d.payoutsPerYear);
      return {
        ...d,
        quantity: qty,
        avgCost: h.avg_cost,
        livePrice: livePx,
        dividendYieldPercent:
          livePx > 0 && annualDps > 0 ? (annualDps / livePx) * 100 : d.dividendYieldPercent,
        estimatedNextPayoutNative: qty * d.dividendPerShare,
        estimatedAnnualPayoutNative: qty * annualDps,
        yieldOnCostPercent: h.avg_cost > 0 ? (annualDps / h.avg_cost) * 100 : 0,
      };
    });
  }, [dividends, holdings]);

  const toDisplayAmt = useCallback(
    (amt: number, cur: CurrencyCode) => {
      const norm = cur === 'USDT' ? 'USD' : cur;
      const target = displayCurrency === 'USDT' ? 'USD' : displayCurrency;
      if (norm === target) return amt;
      return target === 'TWD' ? amt * fxRate : amt / fxRate;
    },
    [displayCurrency, fxRate],
  );

  const payingDividends = useMemo(
    () =>
      liveDividendList
        .filter((d) => d.hasDividend)
        .sort((a, b) => {
          if (a.exDateMs && b.exDateMs) return a.exDateMs - b.exDateMs;
          if (a.exDateMs) return -1;
          if (b.exDateMs) return 1;
          return b.estimatedAnnualPayoutNative - a.estimatedAnnualPayoutNative;
        }),
    [liveDividendList],
  );

  const nonPayingDividends = useMemo(
    () => liveDividendList.filter((d) => !d.hasDividend),
    [liveDividendList],
  );

  const dividendSummary = useMemo(() => {
    const totalNextDisplay = payingDividends.reduce(
      (s, d) => s + toDisplayAmt(d.estimatedNextPayoutNative, d.currency),
      0,
    );
    const totalAnnualDisplay = payingDividends.reduce(
      (s, d) => s + toDisplayAmt(d.estimatedAnnualPayoutNative, d.currency),
      0,
    );
    const nearest = payingDividends.find((d) => d.exDateMs !== null) || null;
    return {
      totalNextDisplay,
      totalAnnualDisplay,
      nearest,
    };
  }, [payingDividends, toDisplayAmt]);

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

  const handleRecordEstimatedDividend = async (d: HoldingDividendEstimate) => {
    const h = holdings.find((x) => x.quoteKey === d.quoteKey);
    if (!h || d.estimatedNextPayoutNative <= 0) return;
    setRecordingKey(d.quoteKey);
    try {
      const rounded = Math.round(d.estimatedNextPayoutNative * 100) / 100;
      const dateStr = d.exDateMs
        ? new Date(d.exDateMs).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);
      await onAddTransaction({
        holding_id: h.id,
        tx_type: 'dividend',
        symbol: h.symbol,
        category_id: h.category_id,
        quantity: 0,
        unit_price: rounded,
        fee: 0,
        total_amount: rounded,
        currency: h.quote_currency,
        tx_date: dateStr,
        note: `${d.status === 'confirmed' ? '已確定' : '預估'}配息入帳（每股 ${formatUnitPrice(d.dividendPerShare, d.currency)} × ${formatQuantity(h.quantity)}）`,
      });
      setRecordedKey(d.quoteKey);
      window.setTimeout(() => setRecordedKey(null), 2200);
    } finally {
      setRecordingKey(null);
    }
  };

  const liveClockStr = new Date(nowMs).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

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
                <span className="relative z-10 flex items-center gap-1.5">
                  <span>{t === 'all' ? '全部交易' : TX_BADGE[t].label}</span>
                  {t === 'dividend' && payingDividends.length > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-num ${
                        active ? 'bg-white/20 text-white' : 'bg-accent-soft text-accent'
                      }`}
                    >
                      {payingDividends.length}
                    </span>
                  )}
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

      {/* Compact Live Dividend Prompt on 'all' filter */}
      {filterType === 'all' && payingDividends.length > 0 && (
        <button
          type="button"
          onClick={() => setFilterType('dividend')}
          className="w-full text-left p-3.5 md:px-5 rounded-2xl bg-surface-1 hover:bg-surface-2 border border-hairline flex flex-wrap items-center justify-between gap-2 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 text-[12.5px]">
            <span className="w-2 h-2 rounded-full bg-[var(--market-up)] animate-pulse shrink-0" />
            <Coins className="w-4 h-4 text-accent shrink-0" />
            <span className="text-ink-muted">
              已依現有持倉自動適配 <strong className="text-ink">{payingDividends.length} 檔</strong> 配息標的 ·
              預估年領股利{' '}
              <strong className="font-mono-num text-ink">
                {hideAmounts
                  ? MASK_AMOUNT
                  : formatMoney(dividendSummary.totalAnnualDisplay, displayCurrency)}
              </strong>
              {dividendSummary.nearest && (
                <span className="text-ink-subtle ml-1.5 font-mono-num">
                  · 最近：{dividendSummary.nearest.symbol}（
                  {formatCountdown(dividendSummary.nearest.exDateMs, nowMs)}）
                </span>
              )}
            </span>
          </div>
          <span className="text-[12px] text-accent font-medium shrink-0">
            展開股利即時試算 →
          </span>
        </button>
      )}

      {/* Full Live Auto-Adapting Dividend Schedule & Payout Estimator in 'dividend' tab */}
      {filterType === 'dividend' && (
        <SpotlightCard className="p-4 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-accent-soft border border-accent/25 flex items-center justify-center shrink-0">
                <CalendarClock className="w-4.5 h-4.5 text-accent" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-[15px] font-semibold text-ink">
                    持倉自動配息追蹤與即時試算
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-mono-num bg-[var(--market-up-bg)] text-[var(--market-up)] flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--market-up)] animate-pulse" />
                    每秒更新 · {liveClockStr}
                  </span>
                </div>
                <p className="text-[11.5px] text-ink-subtle mt-0.5">
                  自動偵測現有持倉的最近與 upcoming 除息公告，依持有股數即時試算單期與年領股利
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {divLastUpdatedAt && (
                <span className="text-[11px] font-mono-num text-ink-tertiary hidden sm:inline">
                  資料同步於 {new Date(divLastUpdatedAt).toLocaleTimeString('zh-TW', { hour12: false })}
                </span>
              )}
              <MotionButton
                onClick={loadDividends}
                disabled={divLoading}
                className="px-3 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${divLoading ? 'animate-spin' : ''}`} />
                <span>重新偵測配息</span>
              </MotionButton>
            </div>
          </div>

          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-surface-2 border border-hairline">
              <div className="text-[11px] text-ink-subtle">可配息持倉標的</div>
              <div className="text-[18px] font-mono-num font-semibold text-ink mt-1">
                {payingDividends.length}{' '}
                <span className="text-[12px] font-normal text-ink-subtle">
                  / {holdings.length} 檔
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-2 border border-hairline">
              <div className="text-[11px] text-ink-subtle">最近除息即時倒數</div>
              <div className="text-[13.5px] font-mono-num font-semibold text-ink mt-1 truncate">
                {dividendSummary.nearest ? (
                  <span>
                    <span className="text-accent mr-1">{dividendSummary.nearest.symbol}</span>
                    {formatCountdown(dividendSummary.nearest.exDateMs, nowMs)}
                  </span>
                ) : (
                  '尚無配息排程'
                )}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-2 border border-hairline">
              <div className="text-[11px] text-ink-subtle">下期合計試算股利 ({displayCurrency})</div>
              <div
                className="text-[18px] font-mono-num font-semibold mt-1"
                style={{ color: 'var(--market-up)' }}
              >
                {hideAmounts
                  ? MASK_AMOUNT
                  : formatMoney(dividendSummary.totalNextDisplay, displayCurrency)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-2 border border-hairline">
              <div className="text-[11px] text-ink-subtle">預估年度總股利 ({displayCurrency})</div>
              <div className="text-[18px] font-mono-num font-semibold text-ink mt-1">
                {hideAmounts
                  ? MASK_AMOUNT
                  : formatMoney(dividendSummary.totalAnnualDisplay, displayCurrency)}
              </div>
            </div>
          </div>

          {/* Dividend-Paying Holdings List */}
          {divLoading && payingDividends.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-ink-subtle">
              正在自動偵測持倉股利與除息日資料...
            </div>
          ) : payingDividends.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-ink-subtle">
              目前持倉中尚未偵測到會配股／配息的股票或 ETF
            </div>
          ) : (
            <div className="space-y-2.5">
              {payingDividends.map((d) => {
                const isConfirmed = d.status === 'confirmed';
                const matched = holdingMap.get(d.symbol);
                const nextDisplay = toDisplayAmt(d.estimatedNextPayoutNative, d.currency);
                const annualDisplay = toDisplayAmt(d.estimatedAnnualPayoutNative, d.currency);
                const countdownStr = formatCountdown(d.exDateMs, nowMs);
                const isRecording = recordingKey === d.quoteKey;
                const isRecorded = recordedKey === d.quoteKey;

                return (
                  <div
                    key={d.quoteKey}
                    className="p-3.5 md:p-4 rounded-xl bg-surface-2/80 border border-hairline hover:border-hairline-strong transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                      <AssetAvatar
                        logoUrl={matched?.logo_url}
                        symbol={d.symbol}
                        categoryId={d.categoryId}
                        currency={d.currency}
                        color={matched?.categoryColor || '#3264ff'}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num font-semibold text-[14px] text-ink">
                            {d.symbol}
                          </span>
                          <span className="text-[13px] text-ink-muted truncate">
                            {d.displayName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium inline-flex items-center gap-1 ${
                              isConfirmed
                                ? 'bg-[var(--market-up-bg)] text-[var(--market-up)]'
                                : 'bg-amber-500/15 text-amber-400'
                            }`}
                          >
                            {isConfirmed ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" /> 已確定除息日
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3 h-3" /> 預計除息日
                              </>
                            )}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] bg-surface-3 text-ink-subtle border border-hairline">
                            {d.frequencyLabel}
                          </span>
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] font-mono-num text-ink-subtle">
                          <span>
                            {isConfirmed ? '除息日' : '預估除息日'}：
                            <strong className="text-ink-muted ml-0.5">
                              {formatDateYmd(d.exDateMs)}
                            </strong>
                          </span>
                          <span>
                            {isConfirmed ? '發放日' : '預估發放'}：
                            <strong className="text-ink-muted ml-0.5">
                              {formatDateYmd(d.paymentDateMs)}
                            </strong>
                          </span>
                          <span className="text-accent font-medium">{countdownStr}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 pt-2.5 lg:pt-0 border-t lg:border-t-0 border-hairline/70 shrink-0">
                      <div className="text-left lg:text-right font-mono-num">
                        <div className="text-[11px] text-ink-subtle">
                          每股配息 × 持有股數
                        </div>
                        <div className="text-[12.5px] text-ink-muted mt-0.5">
                          {formatUnitPrice(d.dividendPerShare, d.currency)} ×{' '}
                          {hideAmounts ? MASK_SHORT : formatQuantity(d.quantity)}
                        </div>
                      </div>

                      <div className="text-left lg:text-right font-mono-num">
                        <div className="text-[11px] text-ink-subtle">
                          預估本次股利 / 年領
                        </div>
                        <div
                          className="text-[13.5px] font-semibold mt-0.5"
                          style={{ color: 'var(--market-up)' }}
                        >
                          {hideAmounts ? MASK_AMOUNT : formatMoney(nextDisplay, displayCurrency)}
                          <span className="text-[11px] font-normal text-ink-subtle ml-1.5">
                            (年{' '}
                            {hideAmounts
                              ? MASK_AMOUNT
                              : formatMoney(annualDisplay, displayCurrency)}
                            )
                          </span>
                        </div>
                        <div className="text-[10.5px] text-ink-tertiary mt-0.5">
                          成本殖利率 {d.yieldOnCostPercent.toFixed(2)}%
                        </div>
                      </div>

                      <MotionButton
                        onClick={() => handleRecordEstimatedDividend(d)}
                        disabled={isRecording || d.estimatedNextPayoutNative <= 0}
                        className="px-3 py-1.5 rounded-full bg-accent-soft hover:bg-accent text-accent hover:text-white border border-accent/30 text-[11.5px] font-medium cursor-pointer transition-colors disabled:opacity-50"
                      >
                        {isRecorded ? '已入帳' : isRecording ? '寫入中...' : '入帳此筆股利'}
                      </MotionButton>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {nonPayingDividends.length > 0 && (
            <div className="pt-2 border-t border-hairline text-[11.5px] text-ink-tertiary flex flex-wrap items-center gap-1.5">
              <span>目前無配息紀錄／非配息標的（已檢查）：</span>
              {nonPayingDividends.map((n) => (
                <span
                  key={n.quoteKey}
                  className="px-2 py-0.5 rounded-full bg-surface-2 border border-hairline font-mono-num text-ink-subtle"
                >
                  {n.symbol}
                </span>
              ))}
            </div>
          )}
        </SpotlightCard>
      )}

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
