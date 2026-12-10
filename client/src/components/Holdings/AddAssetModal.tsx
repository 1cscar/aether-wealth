import React, { useEffect, useState } from 'react';
import { Loader2, Search, Sparkles, X } from 'lucide-react';
import { AssetCategory, CurrencyCode, EnrichedHolding, RuntimeMode, SearchResult } from '../../types';
import { cloudClient } from '../../sync/cloudClient';
import { formatMoney, formatPercent, formatUnitPrice } from '../../utils/format';
import { AssetAvatar } from '../Common/AssetAvatar';

interface AddAssetModalProps {
  open: boolean;
  runtimeMode: RuntimeMode;
  editingHolding: EnrichedHolding | null;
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
  }) => Promise<void>;
  onSaveEdit: (
    id: number,
    patch: {
      display_name: string;
      quantity: number;
      avg_cost: number;
      manual_price?: number | null;
      notes: string;
    },
  ) => Promise<void>;
}

export const AddAssetModal: React.FC<AddAssetModalProps> = ({
  open,
  runtimeMode,
  editingHolding,
  categories,
  fxRate,
  displayCurrency,
  onClose,
  onSaveNew,
  onSaveEdit,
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

  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [livePreviewPrice, setLivePreviewPrice] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    }
  }, [open, editingHolding]);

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

  if (!open) return null;

  const qtyNum = Number(quantity) || 0;
  const costNum = Number(avgCost) || 0;
  const totalCost = qtyNum * costNum;
  const estMarketVal = livePreviewPrice ? qtyNum * livePreviewPrice : null;
  const estPnl = estMarketVal !== null ? estMarketVal - totalCost : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!symbol.trim()) {
      setError('請輸入資產代號');
      return;
    }
    if (!(qtyNum > 0)) {
      setError('持有數量必須大於 0');
      return;
    }
    if (costNum < 0) {
      setError('成本價不可小於 0');
      return;
    }

    setSaving(true);
    try {
      if (editingHolding) {
        await onSaveEdit(editingHolding.id, {
          display_name: displayName.trim() || symbol.trim(),
          quantity: qtyNum,
          avg_cost: costNum,
          manual_price: categoryId === 'cash' ? Number(manualPrice || 1) : null,
          notes,
        });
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
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存失敗');
    } finally {
      setSaving(false);
    }
  };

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
                {editingHolding ? `編輯持倉 · ${editingHolding.symbol}` : '新增資產標的與成本'}
              </h3>
              <p className="text-[11.5px] text-ink-subtle mt-0.5 truncate">
                支援台股、美股、加密貨幣即時串接與 TradingView 頭像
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
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="例如 台積電 / NVIDIA"
                className="w-full px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] text-ink"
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] text-ink-subtle mb-1.5">持有股數 / 數量</label>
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
                <label className="text-[12px] text-ink-subtle">單位成本價 ({currency})</label>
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

          {categoryId === 'cash' && (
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
              <div>
                <div className="text-ink-subtle">投入總成本</div>
                <div className="font-mono-num font-medium text-ink mt-0.5">
                  {formatMoney(
                    displayCurrency === 'TWD' && currency !== 'TWD' ? totalCost * fxRate : totalCost,
                    displayCurrency === 'TWD' ? 'TWD' : currency,
                  )}
                </div>
              </div>
              {estMarketVal !== null && estPnl !== null && (
                <div className="text-right">
                  <div className="text-ink-subtle">即時市值 / 預估損益</div>
                  <div className="font-mono-num mt-0.5">
                    <span className="text-ink mr-2">
                      {formatMoney(
                        displayCurrency === 'TWD' && currency !== 'TWD' ? estMarketVal * fxRate : estMarketVal,
                        displayCurrency === 'TWD' ? 'TWD' : currency,
                      )}
                    </span>
                    <span style={{ color: estPnl >= 0 ? 'var(--market-up)' : 'var(--market-down)' }}>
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
              {saving ? '儲存中...' : editingHolding ? '儲存變更' : '加入資產組合'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
