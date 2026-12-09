import React, { useState } from 'react';
import { Download, Moon, Plus, RefreshCcw, RotateCcw, Smartphone, Sun, Trash2 } from 'lucide-react';
import { AppSettings, AssetCategory, CurrencyCode, ProviderHealth } from '../../types';
import { formatRelativeTime } from '../../utils/format';

interface SettingsViewProps {
  settings: AppSettings;
  categories: AssetCategory[];
  providerHealth: ProviderHealth[];
  wsConnected: boolean;
  measuredIntervalMs: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onCreateCategory: (payload: {
    id: string;
    name: string;
    quote_provider: 'twse' | 'yahoo' | 'binance' | 'manual';
    default_currency: CurrencyCode;
    color: string;
  }) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onOpenInstallModal: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  categories,
  providerHealth,
  wsConnected,
  measuredIntervalMs,
  onUpdateSettings,
  onCreateCategory,
  onResetDemo,
  onClearAll,
  onOpenInstallModal,
}) => {
  const [catName, setCatName] = useState('');
  const [catId, setCatId] = useState('');
  const [catProvider, setCatProvider] = useState<'manual' | 'yahoo' | 'twse' | 'binance'>('manual');
  const [catCurrency, setCatCurrency] = useState<CurrencyCode>('TWD');
  const [catColor, setCatColor] = useState('#10b981');
  const [catMsg, setCatMsg] = useState<string | null>(null);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatMsg(null);
    try {
      await onCreateCategory({
        id: catId || catName.toLowerCase().replace(/\s+/g, '_'),
        name: catName,
        quote_provider: catProvider,
        default_currency: catCurrency,
        color: catColor,
      });
      setCatName('');
      setCatId('');
      setCatMsg('已成功擴充新資產類別！');
    } catch (err) {
      setCatMsg(err instanceof Error ? err.message : '建立失敗');
    }
  };

  return (
    <div className="space-y-5 md:space-y-6 max-w-5xl">
      {/* Appearance & App Mode */}
      <div className="surface-card p-5 md:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-medium text-ink">介面配色與 App 安裝</h3>
          <p className="text-[12px] text-ink-subtle mt-0.5">
            自由切換純黑 OLED 底色或明亮白底模式，並可將系統安裝至手機／平板主畫面
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-0.5 rounded-full bg-canvas border border-hairline">
            <button
              onClick={() => onUpdateSettings({ theme: 'black' })}
              className={`px-3 py-1.5 rounded-full text-[12px] flex items-center gap-1.5 cursor-pointer ${
                settings.theme === 'black' ? 'bg-accent text-white font-medium' : 'text-ink-subtle'
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> 純黑底
            </button>
            <button
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`px-3 py-1.5 rounded-full text-[12px] flex items-center gap-1.5 cursor-pointer ${
                settings.theme === 'light' ? 'bg-accent text-white font-medium' : 'text-ink-subtle'
              }`}
            >
              <Sun className="w-3.5 h-3.5" /> 白底
            </button>
          </div>
          <button
            onClick={onOpenInstallModal}
            className="px-3.5 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5 text-accent" /> 手機／平板安裝 App 指引
          </button>
        </div>
      </div>

      {/* Live Quote Provider Health */}
      <div className="surface-card p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-[15px] font-medium text-ink">公開即時報價引擎健康度</h3>
            <p className="text-[12px] text-ink-subtle mt-0.5">
              WebSocket 推播通道：{wsConnected ? `已連線 (實測間隔 ${measuredIntervalMs}ms)` : '重連中'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-ink-subtle">推播頻率：</span>
            {[200, 500, 1000].map((ms) => (
              <button
                key={ms}
                onClick={() => onUpdateSettings({ refresh_interval_ms: ms })}
                className={`px-3 py-1 rounded-full text-[12px] font-mono-num cursor-pointer ${
                  settings.refresh_interval_ms === ms
                    ? 'bg-accent text-white font-medium'
                    : 'bg-surface-2 text-ink-subtle border border-hairline hover:text-ink'
                }`}
              >
                {ms === 200 ? '0.2s (200ms)' : `${ms / 1000}s`}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {providerHealth.map((p) => {
            const ok = p.status === 'connected' || p.status === 'polling';
            return (
              <div
                key={p.provider}
                className="p-4 rounded-xl bg-surface-2 border border-hairline flex items-start justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{
                        backgroundColor: ok
                          ? 'var(--market-up)'
                          : p.status === 'degraded'
                            ? '#f59e0b'
                            : 'var(--text-tertiary)',
                      }}
                    />
                    <span className="text-[13.5px] font-medium text-ink">{p.label}</span>
                  </div>
                  <div className="text-[11.5px] text-ink-subtle mt-1">{p.mode}</div>
                  {p.lastError && (
                    <div className="text-[11px] text-[var(--market-down)] mt-1">錯誤: {p.lastError}</div>
                  )}
                </div>
                <div className="text-right font-mono-num text-[11.5px] text-ink-subtle shrink-0">
                  <div className="text-ink-muted">訂閱 {p.subscribedCount} 檔</div>
                  <div>{formatRelativeTime(p.lastUpdateAt)}</div>
                  <div>{p.ticksPerMinute} ticks/m</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Extensible Asset Categories */}
      <div className="surface-card p-5 md:p-6 space-y-4">
        <div>
          <h3 className="text-[15px] font-medium text-ink">資產類別擴充管理</h3>
          <p className="text-[12px] text-ink-subtle mt-0.5">
            系統支援動態新增額外資產類別（例如：不動產、黃金、債券基金、私募股權等）
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <span
              key={c.id}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-2 border border-hairline text-[12.5px] text-ink-muted"
            >
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.color }} />
              <span>{c.name}</span>
              <span className="text-[11px] font-mono-num text-ink-tertiary">
                ({c.quote_provider}/{c.default_currency})
              </span>
            </span>
          ))}
        </div>

        <form onSubmit={handleAddCategory} className="pt-3 border-t border-hairline grid grid-cols-1 sm:grid-cols-5 gap-3">
          <input
            type="text"
            required
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="類別名稱 (例: 黃金/債券)"
            className="px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] text-ink"
          />
          <input
            type="text"
            value={catId}
            onChange={(e) => setCatId(e.target.value)}
            placeholder="英文代號 (例: bond)"
            className="px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] font-mono-num text-ink"
          />
          <select
            value={catProvider}
            onChange={(e) => setCatProvider(e.target.value as typeof catProvider)}
            className="px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] text-ink"
          >
            <option value="manual">手動估值 (Manual)</option>
            <option value="yahoo">Yahoo Finance</option>
            <option value="twse">TWSE 台股</option>
            <option value="binance">Binance 加密貨幣</option>
          </select>
          <select
            value={catCurrency}
            onChange={(e) => setCatCurrency(e.target.value as CurrencyCode)}
            className="px-3 py-2 rounded-xl bg-canvas border border-hairline text-[12.5px] font-mono-num text-ink"
          >
            <option value="TWD">TWD</option>
            <option value="USD">USD</option>
          </select>
          <div className="flex gap-2">
            <input
              type="color"
              value={catColor}
              onChange={(e) => setCatColor(e.target.value)}
              className="w-10 h-9 rounded bg-canvas border border-hairline cursor-pointer"
            />
            <button
              type="submit"
              className="flex-1 px-3 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> 新增
            </button>
          </div>
        </form>
        {catMsg && <div className="text-[12px] text-accent">{catMsg}</div>}
      </div>

      {/* Preferences & Backup */}
      <div className="surface-card p-5 md:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-medium text-ink">資料備份與重置</h3>
          <p className="text-[12px] text-ink-subtle mt-0.5">
            所有持倉與收支皆儲存於本地 SQLite 資料庫 (`server/data/portfolio.db`)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/api/export"
            download="aetherwealth-backup.json"
            className="px-4 py-2 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> 匯出 JSON 備份
          </a>
          <button
            onClick={() => {
              if (confirm('確定要還原初始示範資產資料嗎？這會覆蓋目前持倉。')) {
                onResetDemo();
              }
            }}
            className="px-4 py-2 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> 重設示範資料
          </button>
          <button
            onClick={() => {
              if (confirm('確定要清空所有持倉與交易紀錄嗎？此動作無法復原。')) {
                onClearAll();
              }
            }}
            className="px-4 py-2 rounded-full bg-[var(--market-down-bg)] border border-[var(--market-down)]/30 text-[12.5px] text-[var(--market-down)] flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> 清空全部資料
          </button>
          <button
            onClick={() =>
              onUpdateSettings({
                color_scheme: settings.color_scheme === 'us' ? 'tw' : 'us',
              })
            }
            className="px-4 py-2 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCcw className="w-3.5 h-3.5" />
            {settings.color_scheme === 'us' ? '目前：綠漲紅跌' : '目前：紅漲綠跌'}
          </button>
        </div>
      </div>
    </div>
  );
};
