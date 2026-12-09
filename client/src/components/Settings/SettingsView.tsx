import React, { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowUpCircle,
  ChevronRight,
  Cloud,
  Database,
  Download,
  FolderPlus,
  KeyRound,
  LogOut,
  Moon,
  Plus,
  RefreshCcw,
  RotateCcw,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  AccountStatus,
  AppSettings,
  AssetCategory,
  CurrencyCode,
  LocalAuthStatus,
  ProviderHealth,
  RuntimeMode,
  VersionCheckResult,
} from '../../types';
import { formatRelativeTime } from '../../utils/format';

type SettingsSubView = 'main' | 'quotes' | 'categories' | 'backup';

interface SettingsViewProps {
  settings: AppSettings;
  categories: AssetCategory[];
  providerHealth: ProviderHealth[];
  wsConnected: boolean;
  measuredIntervalMs: number;
  localAuth: LocalAuthStatus;
  accountStatus: AccountStatus;
  versionInfo: VersionCheckResult | null;
  runtimeMode: RuntimeMode;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onCreateCategory: (payload: {
    id: string;
    name: string;
    quote_provider: 'twse' | 'yahoo' | 'binance' | 'manual';
    default_currency: CurrencyCode;
    color: string;
  }) => Promise<void>;
  onUpdateLocalProfile: (input: {
    nickname?: string;
    avatarDataUrl?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<LocalAuthStatus>;
  onLogoutLocal: () => Promise<void>;
  onCheckUpdate: () => Promise<void>;
  onTriggerUpdate: () => Promise<void>;
  onResetDemo: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onOpenInstallModal: () => void;
  onOpenCloudSyncModal: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  categories,
  providerHealth,
  wsConnected,
  measuredIntervalMs,
  localAuth,
  accountStatus,
  versionInfo,
  runtimeMode,
  onUpdateSettings,
  onCreateCategory,
  onUpdateLocalProfile,
  onLogoutLocal,
  onCheckUpdate,
  onTriggerUpdate,
  onResetDemo,
  onClearAll,
  onOpenInstallModal,
  onOpenCloudSyncModal,
}) => {
  const [subView, setSubView] = useState<SettingsSubView>('main');

  // Profile editing states
  const [nickname, setNickname] = useState(localAuth.nickname || localAuth.username);
  const [editingProfile, setEditingProfile] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);
  const [checkingVersion, setCheckingVersion] = useState(false);

  // Category creation states
  const [catName, setCatName] = useState('');
  const [catId, setCatId] = useState('');
  const [catProvider, setCatProvider] = useState<'manual' | 'yahoo' | 'twse' | 'binance'>('manual');
  const [catCurrency, setCatCurrency] = useState<CurrencyCode>('TWD');
  const [catColor, setCatColor] = useState('#10b981');
  const [catMsg, setCatMsg] = useState<string | null>(null);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setProfileErr('頭像圖片請小於 1MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        try {
          await onUpdateLocalProfile({ avatarDataUrl: reader.result });
          setProfileMsg('頭像已更新');
        } catch (err) {
          setProfileErr(err instanceof Error ? err.message : '頭像更新失敗');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr(null);
    setProfileMsg(null);
    try {
      await onUpdateLocalProfile({ nickname });
      setEditingProfile(false);
      setProfileMsg('個人暱稱已儲存');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : '更新失敗');
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr(null);
    setProfileMsg(null);
    try {
      await onUpdateLocalProfile({ currentPassword, newPassword });
      setChangingPwd(false);
      setCurrentPassword('');
      setNewPassword('');
      setProfileMsg('本機帳號密碼已變更');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : '密碼變更失敗');
    }
  };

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

  if (subView === 'quotes') {
    return (
      <div className="space-y-5 max-w-4xl">
        <button
          onClick={() => setSubView('main')}
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> 返回帳戶與設定
        </button>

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
      </div>
    );
  }

  if (subView === 'categories') {
    return (
      <div className="space-y-5 max-w-4xl">
        <button
          onClick={() => setSubView('main')}
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> 返回帳戶與設定
        </button>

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

          <form
            onSubmit={handleAddCategory}
            className="pt-3 border-t border-hairline grid grid-cols-1 sm:grid-cols-5 gap-3"
          >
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
              <option value="USDT">USDT</option>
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
      </div>
    );
  }

  if (subView === 'backup') {
    return (
      <div className="space-y-5 max-w-4xl">
        <button
          onClick={() => setSubView('main')}
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> 返回帳戶與設定
        </button>

        <div className="surface-card p-5 md:p-6 space-y-4">
          <div>
            <h3 className="text-[15px] font-medium text-ink">本機資料庫備份與重置</h3>
            <p className="text-[12px] text-ink-subtle mt-0.5">
              持倉與收支皆儲存於本機加密目錄（帳號檔不隨匯出檔外洩）
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {runtimeMode === 'server' && (
              <a
                href="/api/export"
                download="aetherwealth-backup.json"
                className="px-4 py-2 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> 匯出 JSON 備份
              </a>
            )}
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
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Primary Section: Local Account Profile */}
      <div className="surface-card p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <label className="relative group cursor-pointer shrink-0">
              {localAuth.avatarDataUrl ? (
                <img
                  src={localAuth.avatarDataUrl}
                  alt={localAuth.nickname}
                  className="w-16 h-16 rounded-2xl border border-hairline object-cover bg-surface-2"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-accent text-white flex items-center justify-center text-[20px] font-semibold">
                  {(localAuth.nickname || localAuth.username || 'U').slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="absolute inset-0 rounded-2xl bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[11px] text-white font-medium">
                更換
              </span>
              <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
            </label>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[18px] font-semibold text-ink truncate">
                  {localAuth.nickname || localAuth.username || '本機帳戶'}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] bg-accent-soft text-accent border border-accent/25">
                  本機唯一辨識
                </span>
              </div>
              <div className="text-[12.5px] font-mono-num text-ink-subtle mt-0.5">
                @{localAuth.username}
                {localAuth.createdAt ? ` · 建立於 ${localAuth.createdAt.slice(0, 10)}` : ''}
              </div>
              <div className="text-[11px] font-mono-num text-ink-tertiary mt-1 truncate max-w-md">
                儲存位置：{localAuth.storagePath}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setNickname(localAuth.nickname || localAuth.username);
                setEditingProfile(!editingProfile);
                setChangingPwd(false);
              }}
              className="px-3.5 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted hover:text-ink cursor-pointer"
            >
              編輯暱稱
            </button>
            <button
              onClick={() => {
                setChangingPwd(!changingPwd);
                setEditingProfile(false);
              }}
              className="px-3.5 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" /> 更改密碼
            </button>
            <button
              onClick={onLogoutLocal}
              className="px-3.5 py-1.5 rounded-full bg-[var(--market-down-bg)] text-[var(--market-down)] text-[12.5px] flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> 鎖定登出
            </button>
          </div>
        </div>

        {editingProfile && (
          <form onSubmit={handleSaveNickname} className="pt-4 border-t border-hairline flex flex-wrap gap-2.5">
            <input
              type="text"
              required
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="輸入新的顯示暱稱"
              className="flex-1 min-w-48 px-3.5 py-2 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] text-ink"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium cursor-pointer"
            >
              儲存暱稱
            </button>
          </form>
        )}

        {changingPwd && (
          <form onSubmit={handleSavePassword} className="pt-4 border-t border-hairline grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="目前密碼"
              className="px-3.5 py-2 rounded-xl bg-canvas border border-hairline text-[13px] text-ink"
            />
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="新密碼（至少 4 碼）"
              className="px-3.5 py-2 rounded-xl bg-canvas border border-hairline text-[13px] text-ink"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium cursor-pointer"
            >
              確認變更密碼
            </button>
          </form>
        )}

        {profileMsg && <div className="text-[12px] text-[var(--market-up)]">{profileMsg}</div>}
        {profileErr && <div className="text-[12px] text-[var(--market-down)]">{profileErr}</div>}
      </div>

      {/* Preferences & Version Check */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="surface-card p-5 space-y-3.5">
          <div className="text-[14px] font-medium text-ink">顯示與外觀偏好</div>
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
              onClick={() =>
                onUpdateSettings({
                  color_scheme: settings.color_scheme === 'us' ? 'tw' : 'us',
                })
              }
              className="px-3 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" />
              {settings.color_scheme === 'us' ? 'OKX 薄荷綠漲 / 洋紅跌' : 'OKX 洋紅漲 / 薄荷綠跌'}
            </button>

            <button
              onClick={onOpenInstallModal}
              className="px-3 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5 text-accent" /> App 下載／安裝指引
            </button>
          </div>
        </div>

        {/* Version System Card */}
        <div className="surface-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[14px] font-medium text-ink">系統版本資訊</div>
            <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-mono-num bg-surface-2 border border-hairline text-ink-muted">
              v{versionInfo?.currentVersion || '1.1.0'}
            </span>
          </div>
          <div className="text-[12px] text-ink-subtle">
            {versionInfo?.hasUpdate
              ? `發現新版本 v${versionInfo.latestVersion}，點擊即可自動下載並重啟更新`
              : `目前已是最新版本（v${versionInfo?.currentVersion || '1.1.0'}）`}
          </div>
          <div className="flex flex-wrap gap-2">
            {versionInfo?.hasUpdate ? (
              <button
                onClick={onTriggerUpdate}
                className="px-4 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" /> 更新至新版本 v{versionInfo.latestVersion}
              </button>
            ) : (
              <button
                disabled={checkingVersion || runtimeMode !== 'server'}
                onClick={async () => {
                  setCheckingVersion(true);
                  await onCheckUpdate().finally(() => setCheckingVersion(false));
                }}
                className="px-3.5 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCcw className={`w-3.5 h-3.5 ${checkingVersion ? 'animate-spin' : ''}`} />
                {checkingVersion ? '檢查中...' : '檢查新版本'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Collapsed Advanced Modules (Click to enter sub-view) */}
      <div className="surface-card divide-y divide-hairline overflow-hidden">
        <button
          onClick={() => setSubView('quotes')}
          className="w-full px-5 py-4 flex items-center justify-between hover:bg-surface-2 transition-colors text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-surface-2 border border-hairline flex items-center justify-center text-accent">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[13.5px] font-medium text-ink">公開即時報價引擎健康度</div>
              <div className="text-[11.5px] text-ink-subtle">
                {wsConnected ? `WebSocket 已連線 (${measuredIntervalMs}ms)` : '重連中'} · 管理報價源與推播頻率
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-ink-tertiary" />
        </button>

        <button
          onClick={() => setSubView('categories')}
          className="w-full px-5 py-4 flex items-center justify-between hover:bg-surface-2 transition-colors text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-surface-2 border border-hairline flex items-center justify-center text-accent">
              <FolderPlus className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[13.5px] font-medium text-ink">資產類別擴充管理</div>
              <div className="text-[11.5px] text-ink-subtle">
                目前共 {categories.length} 個資產類別 · 可自訂新增不動產、黃金、債券等
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-ink-tertiary" />
        </button>

        <button
          onClick={() => setSubView('backup')}
          className="w-full px-5 py-4 flex items-center justify-between hover:bg-surface-2 transition-colors text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-surface-2 border border-hairline flex items-center justify-center text-accent">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[13.5px] font-medium text-ink">資料備份與重置</div>
              <div className="text-[11.5px] text-ink-subtle">
                匯出 JSON 備份、重設示範資料或清空持倉
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-ink-tertiary" />
        </button>

        <button
          onClick={onOpenCloudSyncModal}
          className="w-full px-5 py-4 flex items-center justify-between hover:bg-surface-2 transition-colors text-left cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-surface-2 border border-hairline flex items-center justify-center text-accent">
              <Cloud className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[13.5px] font-medium text-ink">跨裝置雲端同步（選用）</div>
              <div className="text-[11.5px] text-ink-subtle">
                {accountStatus.loggedIn
                  ? `已連結 @${accountStatus.username} 私密空間`
                  : '若需在電腦關機時由手機連結同步資料，可在此選用綁定'}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-ink-tertiary" />
        </button>
      </div>
    </div>
  );
};
