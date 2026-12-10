import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, Sparkles, X } from 'lucide-react';
import {
  AssetCategory,
  CurrencyCode,
  EnrichedHolding,
  RuntimeMode,
  SearchResult,
  Transaction,
} from '../../types';
import { cloudClient } from '../../sync/cloudClient';
import { formatMoney, formatPercent, formatQuantity, formatUnitPrice } from '../../utils/format';
import { getHoldingLastTxDate, getTodayDateStr } from '../../utils/portfolioTimeline';
import { AssetAvatar } from '../Common/AssetAvatar';

type EditActionMode = 'edit' | 'buy' | 'sell';

interface AddAssetModalProps {
  open: boolean;
  runtimeMode: RuntimeMode;
  editingHolding: EnrichedHolding | null;
  holdings: EnrichedHolding[];
  transactions: Transaction[];
  categories: AssetCategory[];
  fxRate: number;
  displayCurrency: CurrencyCode;
  onClose: () => void;
  onSaveNew: (payload: {
    symbol: string;
    display_name: string;
    category_id: string;
    market?: string;
    quote_currency?: CurrencyCode;
    quantity: number;
    avg_cost: number;
    manual_price?: number | null;
    logo_url?: string;
    notes?: string;
    tx_type: 'buy' | 'sell';
    tx_date: string;
  }) => Promise<void>;
  onSaveEdit: (
    id: number,
    patch: {
      display_name: string;
      quantity: number;
      avg_cost: number;
      manual_price?: number | null;
      notes: string;
      tx_date?: string;
    },
  ) => Promise<void>;
  onTradeHolding: (payload: {
    holding_id: number;
    tx_type: 'buy' | 'sell';
    quantity: number;
    unit_price: number;
    currency: CurrencyCode;
    tx_date: string;
    note: string;
  }) => Promise<void>;
}

export const AddAssetModal: React.FC<AddAssetModalProps> = ({
  open,
  runtimeMode,
  editingHolding,
  holdings,
  transactions,
  categories,
  fxRate,
  displayCurrency,
  onClose,
  onSaveNew,
  onSaveEdit,
  onTradeHolding,
}) => {
  const [categoryId, setCategoryId] = useState('tw_stock');
  const [symbol, setSymbol] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [market, setMarket] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('TWD');
  const [quantity, setQuantity] = useState('');
  const [avgCost, setAvgCost] = useState('');
  const [manualPrice, setManualPrice] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [notes, setNotes] = useState('');

  const [newTxType, setNewTxType] = useState<'buy' | 'sell'>('buy');
  const [editAction, setEditAction] = useState<EditActionMode>('edit');
  const [txDate, setTxDate] = useState<string>(() => getTodayDateStr());

  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [livePreviewPrice, setLivePreviewPrice] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastTxDateForEditing = useMemo(() => {
    if (!editingHolding) return getTodayDateStr();
    return getHoldingLastTxDate(editingHolding, transactions);
  }, [editingHolding, transactions]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSearchResults([]);
    setLivePreviewPrice(null);

    if (editingHolding) {
      setCategoryId(editingHolding.category_id);
      setSymbol(editingHolding.symbol);
      setDisplayName(editingHolding.display_name);
      setMarket(editingHolding.market);
      setCurrency(editingHolding.quote_currency);
      setQuantity(String(editingHolding.quantity));
      setAvgCost(String(editingHolding.avg_cost));
      setManualPrice(editingHolding.manual_price != null ? String(editingHolding.manual_price) : '');
      setLogoUrl(editingHolding.logo_url || '');
      setNotes(editingHolding.notes || '');
      setLivePreviewPrice(editingHolding.livePrice);
      setEditAction('edit');
      setTxDate(getHoldingLastTxDate(editingHolding, transactions));
    } else {
      setCategoryId('tw_stock');
      setSymbol('');
      setDisplayName('');
      setMarket('');
      setCurrency('TWD');
      setQuantity('');
      setAvgCost('');
      setManualPrice('');
      setLogoUrl('');
      setNotes('');
      setNewTxType('buy');
      setTxDate(getTodayDateStr());
    }
  }, [open, editingHolding]);

  const handleSwitchEditAction = (mode: EditActionMode) => {
    if (!editingHolding || mode === editAction) return;
    setError(null);
    setEditAction(mode);
    if (mode === 'edit') {
      setQuantity(String(editingHolding.quantity));
      setAvgCost(String(editingHolding.avg_cost));
      setNotes(editingHolding.notes || '');
      setTxDate(lastTxDateForEditing);
    } else {
      setQuantity('');
      setAvgCost(String(editingHolding.livePrice || editingHolding.avg_cost));
      setNotes('');
      setTxDate(getTodayDateStr());
    }
  };

  const handleCategoryChange = (nextId: string) => {
    setCategoryId(nextId);
    if (nextId === 'us_stock') setCurrency('USD');
    else if (nextId === 'crypto') setCurrency('USDT');
    else if (nextId === 'tw_stock' || nextId === 'cash') setCurrency('TWD');
    else {
      const cat = categories.find((c) => c.id === nextId);
      if (cat) setCurrency(cat.default_currency);
    }
    setSearchResults([]);
    setLivePreviewPrice(null);
    setLogoUrl('');
  };

  const applySearchResult = (item: SearchResult) => {
    setSymbol(item.symbol);
    setDisplayName(item.name);
    setMarket(item.market);
    setCurrency(item.currency);
    if (item.logo_url) setLogoUrl(item.logo_url);
    if (item.price !== undefined) {
      setLivePreviewPrice(item.price);
      if (!avgCost) {
        setAvgCost(String(item.price));
      }
    }
    setSearchResults([]);
  };

  const handleSearch = async () => {
    if (!symbol.trim() || categoryId === 'cash') return;
    setSearching(true);
    setError(null);
    try {
      if (runtimeMode === 'cloud') {
        const results = await cloudClient.searchMarketCloud(symbol.trim(), categoryId);
        setSearchResults(results);
        if (results.length === 1) applySearchResult(results[0]);
        return;
      }
      const res = await fetch(
        `/api/market/search?q=${encodeURIComponent(symbol.trim())}&category=${encodeURIComponent(categoryId)}`,
      );
      const data = await res.json();
      setSearchResults(data.results || []);
      if (data.results?.length === 1) {
        applySearchResult(data.results[0]);
      }
    } catch {
      setError('搜尋報價失敗，您仍可手動輸入標的資訊');
    } finally {
      setSearching(false);
    }
  };

  if (!open) return null;

  const qtyNum = Number(quantity) || 0;
  const costNum = Number(avgCost) || 0;
  const totalCost = qtyNum * costNum;
  const estMarketVal = livePreviewPrice ? qtyNum * livePreviewPrice : null;
  const estPnl = estMarketVal !== null ? estMarketVal - totalCost : null;

  const normalizedSymForSell = (() => {
    let s = symbol.trim().toUpperCase();
    if (categoryId === 'crypto' && s && !s.endsWith('USDT')) s = `${s}USDT`;
    if (categoryId === 'tw_stock') s = s.replace(/\.TWO?$/i, '');
    return s;
  })();

  const existingForNewSell =
    !editingHolding && newTxType === 'sell'
      ? holdings.find(
          (h) => h.category_id === categoryId && h.symbol.toUpperCase() === normalizedSymForSell,
        ) || null
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!symbol.trim()) {
      setError('請輸入資產代號');
      return;
    }
    if (!txDate) {
      setError('請選擇交易日期');
      return;
    }
    if (!(qtyNum > 0)) {
      setError(editingHolding && editAction === 'sell' ? '賣出數量必須大於 0' : '數量必須大於 0');
      return;
    }
    if (costNum < 0) {
      setError('價格不可小於 0');
      return;
    }

    if (editingHolding) {
      if (editAction === 'sell' && qtyNum > editingHolding.quantity + 1e-9) {
        setError(`賣出數量不可超過目前持有數量（${formatQuantity(editingHolding.quantity)}）`);
        return;
      }
    } else if (newTxType === 'sell') {
      if (!existingForNewSell) {
        setError('目前尚未持有此標的，無法建立賣出紀錄');
        return;
      }
      if (qtyNum > existingForNewSell.quantity + 1e-9) {
        setError(
          `賣出數量不可超過目前持有數量（${formatQuantity(existingForNewSell.quantity)}）`,
        );
        return;
      }
    }

    setSaving(true);
    try {
      if (editingHolding) {
        if (editAction === 'edit') {
          await onSaveEdit(editingHolding.id, {
            display_name: displayName.trim() || symbol.trim(),
            quantity: qtyNum,
            avg_cost: costNum,
            manual_price: categoryId === 'cash' ? Number(manualPrice || 1) : null,
            notes,
            tx_date: txDate,
          });
        } else {
          await onTradeHolding({
            holding_id: editingHolding.id,
            tx_type: editAction,
            quantity: qtyNum,
            unit_price: costNum,
            currency: editingHolding.quote_currency,
            tx_date: txDate,
            note: notes.trim() || (editAction === 'buy' ? '加碼買入' : '賣出減碼'),
          });
        }
      } else {
        await onSaveNew({
          symbol: symbol.trim(),
          display_name: displayName.trim() || symbol.trim(),
          category_id: categoryId,
          market,
          quote_currency: currency,
          quantity: qtyNum,
          avg_cost: costNum,
          manual_price: categoryId === 'cash' ? Number(manualPrice || 1) : null,
          logo_url: logoUrl,
          notes,
          tx_type: newTxType,
          tx_date: txDate,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存失敗');
    } finally {
      setSaving(false);
    }
  };

  const qtyLabel = editingHolding
    ? editAction === 'buy'
      ? '買入股數 / 數量'
      : editAction === 'sell'
        ? '賣出股數 / 數量'
        : '持有股數 / 數量'
    : newTxType === 'sell'
      ? '賣出股數 / 數量'
      : '買入股數 / 數量';

  const priceLabel = editingHolding
    ? editAction === 'buy'
      ? `買入單價 (${currency})`
      : editAction === 'sell'
        ? `賣出單價 (${currency})`
        : `單位成本價 (${currency})`
    : newTxType === 'sell'
      ? `賣出單價 (${currency})`
      : `買入單價 / 成本 (${currency})`;

  const dateLabel = editingHolding
    ? editAction === 'edit'
      ? '交易日期（同步上次交易）'
      : editAction === 'buy'
        ? '買入日期'
        : '賣出日期'
    : '交易日期';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--bg-scrim)] backdrop-blur-xs">
      <div className="w-full sm:max-w-lg bg-surface-1 border border-hairline rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 md:px-6 py-4 border-b border-hairline flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {(logoUrl || editingHolding || symbol) && (
              <AssetAvatar
                logoUrl={logoUrl}
                symbol={symbol || '?'}
                categoryId={categoryId}
                currency={currency}
                size="sm"
              />
            )}
            <div className="min-w-0">
              <h3 className="text-[15px] md:text-[16px] font-semibold text-ink truncate">
                {editingHolding ? `編輯持倉 · ${editingHolding.symbol}` : '新增資產標的與交易'}
              </h3>
              <p className="text-[11.5px] text-ink-subtle mt-0.5 truncate">
                支援台股、美股、加密貨幣即時串接與依日期重算圖表損益
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-surface-3 text-ink-subtle hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 md:p-6 space-y-4 overflow-y-auto">
          {/* Action Type Selector */}
          {editingHolding ? (
            <div>
              <label className="block text-[12px] text-ink-subtle mb-2">操作模式</label>
              <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-canvas border border-hairline">
                {(
                  [
                    { id: 'edit', label: '修改持倉' },
                    { id: 'buy', label: '買入' },
                    { id: 'sell', label: '賣出' },
                  ] as const
                ).map((opt) => {
                  const active = editAction === opt.id;
                  const activeStyle =
                    opt.id === 'buy'
                      ? 'bg-[var(--market-up-bg)] text-[var(--market-up)] border border-[var(--market-up)]/35 font-medium'
                      : opt.id === 'sell'
                        ? 'bg-[var(--market-down-bg)] text-[var(--market-down)] border border-[var(--market-down)]/35 font-medium'
                        : 'bg-accent text-white font-medium';
                  return (
                    <button
                      type="button"
                      key={opt.id}
                      onClick={() => handleSwitchEditAction(opt.id)}
                      className={`py-1.5 px-2.5 rounded-lg text-[12.5px] transition-colors cursor-pointer ${
                        active ? activeStyle : 'text-ink-subtle hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {editAction === 'edit' && (
                <p className="text-[11px] text-ink-tertiary mt-1.5">
                  直接修改數量不會新增買入或賣出紀錄，會依照上方「交易日期」同步更新並即時重算圖表。
                </p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] text-ink-subtle mb-1.5">交易方向</label>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-canvas border border-hairline">
                  {(
                    [
                      { id: 'buy', label: '買入' },
                      { id: 'sell', label: '賣出' },
                    ] as const
                  ).map((opt) => {
                    const active = newTxType === opt.id;
                    const activeCls =
                      opt.id === 'buy'
                        ? 'bg-accent text-white font-medium'
                        : 'bg-[var(--market-down-bg)] text-[var(--market-down)] border border-[var(--market-down)]/35 font-medium';
                    return (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={() => setNewTxType(opt.id)}
                        className={`py-1.5 rounded-lg text-[12.5px] transition-colors cursor-pointer ${
                          active ? activeCls : 'text-ink-subtle hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block text-[12px] text-ink-subtle mb-1.5">交易日期</label>
                <input
                  type="date"
                  required
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink"
                />
              </div>
            </div>
          )}

          {!editingHolding && (
            <div>
              <label className="block text-[12px] text-ink-subtle mb-2">資產市場類別</label>
              <div className="flex flex-wrap gap-2">
                {categories.map((cat) => {
                  const active = categoryId === cat.id;
                  return (
                    <button
                      type="button"
                      key={cat.id}
                      onClick={() => handleCategoryChange(cat.id)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-accent text-white font-medium'
                          : 'bg-canvas text-ink-subtle border border-hairline hover:text-ink'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: active ? '#ffffff' : cat.color }}
                      />
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-[12px] text-ink-subtle mb-1.5">
              標的代號{' '}
              {categoryId === 'tw_stock'
                ? '(例: 2330, 0050)'
                : categoryId === 'us_stock'
                  ? '(例: NVDA, AAPL)'
                  : categoryId === 'crypto'
                    ? '(例: BTC, ETH, SOL)'
                    : '(例: TWD-CASH)'}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                disabled={!!editingHolding}
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !editingHolding && categoryId !== 'cash') {
                    e.preventDefault();
                    handleSearch();
                  }
                }}
                placeholder={categoryId === 'tw_stock' ? '2330' : categoryId === 'us_stock' ? 'NVDA' : 'BTC'}
                className="flex-1 px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13.5px] font-mono-num text-ink disabled:opacity-60"
              />
              {!editingHolding && categoryId !== 'cash' && (
                <button
                  type="button"
                  onClick={handleSearch}
                  disabled={searching || !symbol.trim()}
                  className="px-3.5 py-2 rounded-xl bg-surface-3 hover:bg-surface-2 border border-hairline-strong text-[12.5px] text-ink-muted flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>查詢報價</span>
                </button>
              )}
            </div>

            {existingForNewSell && (
              <div className="mt-1.5 text-[11.5px] text-ink-subtle font-mono-num">
                目前可賣出持倉：{formatQuantity(existingForNewSell.quantity)}（均價{' '}
                {formatUnitPrice(existingForNewSell.avg_cost, existingForNewSell.quote_currency)}）
              </div>
            )}

            {searchResults.length > 0 && (
              <div className="mt-2 rounded-xl bg-canvas border border-hairline-strong divide-y divide-hairline max-h-48 overflow-y-auto">
                {searchResults.map((item) => (
                  <button
                    type="button"
                    key={`${item.symbol}-${item.market}`}
                    onClick={() => applySearchResult(item)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between hover:bg-surface-2 text-left cursor-pointer gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AssetAvatar
                        logoUrl={item.logo_url}
                        symbol={item.symbol}
                        categoryId={item.categoryId}
                        currency={item.currency}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-ink truncate">
                          <span className="font-mono-num mr-2">{item.symbol}</span>
                          <span>{item.name}</span>
                        </div>
                        <div className="text-[11px] text-ink-subtle">
                          {item.market} · {item.currency}
                        </div>
                      </div>
                    </div>
                    {item.price !== undefined && (
                      <div className="text-right font-mono-num shrink-0">
                        <div className="text-[13px] text-ink">
                          {formatUnitPrice(item.price, item.currency)}
                        </div>
                        {item.changePercent !== undefined && (
                          <div
                            className="text-[11px]"
                            style={{
                              color: item.changePercent >= 0 ? 'var(--market-up)' : 'var(--market-down)',
                            }}
                          >
                            {formatPercent(item.changePercent)}
                          </div>
                        )}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-[12px] text-ink-subtle mb-1.5">顯示名稱</label>
              <input
                type="text"
                disabled={!!editingHolding && editAction !== 'edit'}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="例如 台積電 / NVIDIA"
                className="w-full px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] text-ink disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[12px] text-ink-subtle mb-1.5">計價幣別</label>
              <select
                disabled={!!editingHolding}
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink disabled:opacity-60"
              >
                <option value="TWD">TWD</option>
                <option value="USD">USD</option>
                <option value="USDT">USDT</option>
              </select>
            </div>
          </div>

          {editingHolding && (
            <div>
              <label className="block text-[12px] text-ink-subtle mb-1.5">{dateLabel}</label>
              <input
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[12px] text-ink-subtle">{qtyLabel}</label>
                {editingHolding && editAction === 'sell' && (
                  <button
                    type="button"
                    onClick={() => setQuantity(String(editingHolding.quantity))}
                    className="text-[11px] text-accent hover:underline cursor-pointer"
                  >
                    全部 ({formatQuantity(editingHolding.quantity)})
                  </button>
                )}
              </div>
              <input
                type="number"
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="例如 100 或 0.25"
                className="w-full px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13.5px] font-mono-num text-ink"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[12px] text-ink-subtle">{priceLabel}</label>
                {livePreviewPrice !== null && (
                  <button
                    type="button"
                    onClick={() => setAvgCost(String(livePreviewPrice))}
                    className="text-[11px] text-accent hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" /> 帶入市價
                  </button>
                )}
              </div>
              <input
                type="number"
                step="any"
                required
                value={avgCost}
                onChange={(e) => setAvgCost(e.target.value)}
                placeholder="例如 980"
                className="w-full px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13.5px] font-mono-num text-ink"
              />
            </div>
          </div>

          {categoryId === 'cash' && (!editingHolding || editAction === 'edit') && (
            <div>
              <label className="block text-[12px] text-ink-subtle mb-1.5">單位估值 (現金類預設為 1)</label>
              <input
                type="number"
                step="any"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder="1"
                className="w-full px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink"
              />
            </div>
          )}

          <div>
            <label className="block text-[12px] text-ink-subtle mb-1.5">備註 (選填)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="投資策略、券商或錢包來源..."
              className="w-full px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] text-ink"
            />
          </div>

          {qtyNum > 0 && (
            <div className="p-3.5 rounded-xl bg-canvas border border-hairline flex items-center justify-between text-[12.5px]">
              {editingHolding && editAction === 'buy' ? (
                <>
                  <div>
                    <div className="text-ink-subtle">買入金額</div>
                    <div className="font-mono-num font-medium text-ink mt-0.5">
                      {formatMoney(
                        displayCurrency === 'TWD' && currency !== 'TWD' ? totalCost * fxRate : totalCost,
                        displayCurrency === 'TWD' ? 'TWD' : currency,
                      )}
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-ink-subtle">買入後持倉 / 新均價</div>
                    <div className="mt-0.5 text-ink">
                      {formatQuantity(editingHolding.quantity + qtyNum)} · 均價{' '}
                      {formatUnitPrice(
                        (editingHolding.quantity * editingHolding.avg_cost + totalCost) /
                          (editingHolding.quantity + qtyNum),
                        currency,
                      )}
                    </div>
                  </div>
                </>
              ) : editingHolding && editAction === 'sell' ? (
                <>
                  <div>
                    <div className="text-ink-subtle">賣出總額 / 剩餘股數</div>
                    <div className="font-mono-num font-medium text-ink mt-0.5">
                      {formatUnitPrice(totalCost, currency)} · 剩{' '}
                      {formatQuantity(Math.max(0, editingHolding.quantity - qtyNum))}
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-ink-subtle">預估已實現損益</div>
                    {(() => {
                      const realized = (costNum - editingHolding.avg_cost) * qtyNum;
                      return (
                        <div
                          className="mt-0.5 font-medium"
                          style={{
                            color: realized >= 0 ? 'var(--market-up)' : 'var(--market-down)',
                          }}
                        >
                          {formatMoney(
                            displayCurrency === 'TWD' && currency !== 'TWD'
                              ? realized * fxRate
                              : realized,
                            displayCurrency === 'TWD' ? 'TWD' : currency,
                            { showSign: true },
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <div className="text-ink-subtle">
                      {newTxType === 'sell' ? '賣出總額' : '投入總成本'}
                    </div>
                    <div className="font-mono-num font-medium text-ink mt-0.5">
                      {formatMoney(
                        displayCurrency === 'TWD' && currency !== 'TWD' ? totalCost * fxRate : totalCost,
                        displayCurrency === 'TWD' ? 'TWD' : currency,
                      )}
                    </div>
                  </div>
                  {estMarketVal !== null && estPnl !== null && newTxType === 'buy' && (
                    <div className="text-right">
                      <div className="text-ink-subtle">即時市值 / 預估損益</div>
                      <div className="font-mono-num mt-0.5">
                        <span className="text-ink mr-2">
                          {formatMoney(
                            displayCurrency === 'TWD' && currency !== 'TWD'
                              ? estMarketVal * fxRate
                              : estMarketVal,
                            displayCurrency === 'TWD' ? 'TWD' : currency,
                          )}
                        </span>
                        <span
                          style={{ color: estPnl >= 0 ? 'var(--market-up)' : 'var(--market-down)' }}
                        >
                          (
                          {formatMoney(
                            displayCurrency === 'TWD' && currency !== 'TWD' ? estPnl * fxRate : estPnl,
                            displayCurrency === 'TWD' ? 'TWD' : currency,
                            { showSign: true },
                          )}
                          )
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {error && (
            <div className="px-3.5 py-2 rounded-xl bg-[var(--market-down-bg)] border border-[var(--market-down)]/30 text-[12.5px] text-[var(--market-down)]">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full text-[13px] text-ink-subtle hover:text-ink cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[13px] font-medium cursor-pointer disabled:opacity-50"
            >
              {saving
                ? '儲存中...'
                : editingHolding
                  ? editAction === 'buy'
                    ? '確認買入加碼'
                    : editAction === 'sell'
                      ? '確認賣出減碼'
                      : '儲存持倉修改'
                  : newTxType === 'sell'
                    ? '確認賣出'
                    : '確認買入並加入'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
