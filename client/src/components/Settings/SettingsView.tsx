import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowLeft,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Copy,
  Database,
  Download,
  FolderPlus,
  Lock,
  LogOut,
  Moon,
  Plus,
  RefreshCcw,
  RotateCcw,
  Smartphone,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import { cloudClient } from '../../sync/cloudClient';
import {
  AccountStatus,
  AppSettings,
  AssetCategory,
  CurrencyCode,
  ProviderHealth,
  VersionCheckResult,
} from '../../types';
import { formatRelativeTime } from '../../utils/format';
import { CURRENT_VERSION } from '../../utils/version';
import {
  MagneticButton,
  MorphIcon,
  MotionButton,
  SPRING_SMOOTH,
  SPRING_SNAPPY,
  SpotlightCard,
} from '../Motion/MotionPrimitives';

type SettingsSubView = 'main' | 'quotes' | 'categories' | 'backup';

interface SettingsViewProps {
  settings: AppSettings;
  categories: AssetCategory[];
  providerHealth: ProviderHealth[];
  wsConnected: boolean;
  measuredIntervalMs: number;
  accountStatus: AccountStatus;
  versionInfo: VersionCheckResult | null;
  lastVersionCheckAt: number | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onCreateCategory: (payload: {
    id: string;
    name: string;
    quote_provider: 'twse' | 'yahoo' | 'binance' | 'manual';
    default_currency: CurrencyCode;
    color: string;
  }) => Promise<void>;
  onSyncNow: () => Promise<AccountStatus>;
  onLogoutAccount: () => Promise<void>;
  onCheckUpdate: () => Promise<void>;
  onTriggerUpdate: () => Promise<void>;
  onResetDemo: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onOpenCloudSyncModal: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  categories,
  providerHealth,
  wsConnected,
  measuredIntervalMs,
  accountStatus,
  versionInfo,
  lastVersionCheckAt,
  onUpdateSettings,
  onCreateCategory,
  onSyncNow,
  onLogoutAccount,
  onCheckUpdate,
  onTriggerUpdate,
  onResetDemo,
  onClearAll,
  onOpenCloudSyncModal,
}) => {
  const [subView, setSubView] = useState<SettingsSubView>('main');
  const [subDir, setSubDir] = useState<number>(1);
  const [checkingVersion, setCheckingVersion] = useState(false);

  const goSubView = (next: SettingsSubView) => {
    setSubDir(next === 'main' ? -1 : 1);
    setSubView(next);
  };
  const [copiedMobileLink, setCopiedMobileLink] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  // Category creation states
  const [catName, setCatName] = useState('');
  const [catId, setCatId] = useState('');
  const [catProvider, setCatProvider] = useState<'manual' | 'yahoo' | 'twse' | 'binance'>('manual');
  const [catCurrency, setCatCurrency] = useState<CurrencyCode>('TWD');
  const [catColor, setCatColor] = useState('#10b981');
  const [catMsg, setCatMsg] = useState<string | null>(null);

  const mobileLoginUrl = accountStatus.loggedIn ? cloudClient.buildGithubPairingUrl() : null;

  const handleCopyMobileUrl = async () => {
    if (!mobileLoginUrl) return;
    try {
      await navigator.clipboard.writeText(mobileLoginUrl);
      setCopiedMobileLink(true);
      setTimeout(() => setCopiedMobileLink(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadBackup = () => {
    const json = cloudClient.exportBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aetherwealth-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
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

  const renderContent = () => {
  if (subView === 'quotes') {
    return (
      <div className="space-y-5 max-w-4xl">
        <MotionButton
          onClick={() => goSubView('main')}
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> 返回帳戶與設定
        </MotionButton>

        <div className="surface-card p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-[15px] font-medium text-ink">公開即時報價引擎健康度</h3>
              <p className="text-[12px] text-ink-subtle mt-0.5">
                即時行情狀態：{wsConnected ? `已連線 (Crypto ${measuredIntervalMs}ms · 股市 60s)` : '重連中'}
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
        <MotionButton
          onClick={() => goSubView('main')}
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> 返回帳戶與設定
        </MotionButton>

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
              <option value="yahoo">Yahoo / 美股報價</option>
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
        <MotionButton
          onClick={() => goSubView('main')}
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> 返回帳戶與設定
        </MotionButton>

        <div className="surface-card p-5 md:p-6 space-y-4">
          <div>
            <h3 className="text-[15px] font-medium text-ink">瀏覽器資料備份與重置</h3>
            <p className="text-[12px] text-ink-subtle mt-0.5">
              未登入時資料儲存於本機瀏覽器；登入 GitHub 後自動備份同步至您的私密 Gist（憑證不會匯出於 JSON 備份檔）
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handleDownloadBackup}
              className="px-4 py-2 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> 匯出 JSON 備份
            </button>
            <button
              onClick={() => {
                if (confirm('確定要載入範例示範資產資料嗎？這會清除並覆蓋目前持倉。')) {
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
      {/* Primary Section: Guest Mode or GitHub Unified Account + Gated Mobile Link */}
      <SpotlightCard className="p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {accountStatus.loggedIn && accountStatus.avatarUrl ? (
              <img
                src={accountStatus.avatarUrl}
                alt={accountStatus.username}
                className="w-16 h-16 rounded-2xl border border-hairline object-cover bg-surface-2 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-surface-2 border border-hairline text-accent flex items-center justify-center shrink-0">
                {accountStatus.loggedIn ? (
                  <span className="text-[20px] font-semibold">
                    {(accountStatus.username || 'GH').slice(0, 2).toUpperCase()}
                  </span>
                ) : (
                  <User className="w-7 h-7 text-ink-subtle" />
                )}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[18px] font-semibold text-ink truncate">
                  {accountStatus.loggedIn
                    ? accountStatus.name || accountStatus.username
                    : '訪客模式（未登入）'}
                </h2>
                <span
                  className="px-2 py-0.5 rounded-full text-[11px] border"
                  style={
                    accountStatus.loggedIn
                      ? {
                          color: 'var(--market-up)',
                          backgroundColor: 'var(--market-up-bg)',
                          borderColor: 'color-mix(in srgb, var(--market-up) 35%, transparent)',
                        }
                      : undefined
                  }
                >
                  {accountStatus.loggedIn ? 'GitHub 已連線同步' : '單機瀏覽器儲存'}
                </span>
              </div>

              {accountStatus.loggedIn ? (
                <div className="text-[12.5px] font-mono-num text-ink-subtle mt-0.5 truncate">
                  @{accountStatus.username} · Gist {accountStatus.gistId.slice(0, 8)}... ·{' '}
                  {accountStatus.lastSyncedAt
                    ? `上次同步 ${formatRelativeTime(accountStatus.lastSyncedAt)}`
                    : '同步已就緒'}
                </div>
              ) : (
                <div className="text-[12.5px] text-ink-subtle mt-0.5">
                  目前可免登入直接使用，若需電腦與手機雙向同步請使用 GitHub 登入
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {accountStatus.loggedIn ? (
              <>
                <button
                  disabled={syncingNow || accountStatus.syncing}
                  onClick={async () => {
                    setSyncingNow(true);
                    setSyncMsg(null);
                    try {
                      await onSyncNow();
                      setSyncMsg('已完成雙向防衝突同步');
                    } catch (err) {
                      setSyncMsg(err instanceof Error ? err.message : '同步失敗');
                    } finally {
                      setSyncingNow(false);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCcw className={`w-3.5 h-3.5 ${syncingNow || accountStatus.syncing ? 'animate-spin' : ''}`} />
                  立即同步
                </button>
                <button
                  onClick={onOpenCloudSyncModal}
                  className="px-3.5 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12.5px] text-ink-muted hover:text-ink cursor-pointer"
                >
                  管理同步詳情
                </button>
                <button
                  onClick={onLogoutAccount}
                  className="px-3.5 py-1.5 rounded-full bg-[var(--market-down-bg)] text-[var(--market-down)] text-[12.5px] flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> 登出 GitHub
                </button>
              </>
            ) : (
              <MagneticButton
                onClick={onOpenCloudSyncModal}
                className="px-4 py-2 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer shadow-[0_0_20px_rgba(94,106,210,0.25)]"
              >
                <Cloud className="w-3.5 h-3.5" /> 使用 GitHub 登入
              </MagneticButton>
            )}
          </div>
        </div>

        {syncMsg && <div className="text-[12px] text-accent">{syncMsg}</div>}

        {/* Mobile Login Link (Enabled ONLY after GitHub Login) */}
        <div className="pt-4 border-t border-hairline">
          {mobileLoginUrl ? (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--market-up)]" />
                <span>手機端自動登入連結（已隨 GitHub 登入啟用）：</span>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-2 border border-hairline">
                <span className="font-mono-num text-[12px] text-ink truncate">{mobileLoginUrl}</span>
                <MotionButton
                  onClick={handleCopyMobileUrl}
                  className="px-3 py-1 rounded-full bg-accent hover:bg-accent-hover text-[11.5px] text-white flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <MorphIcon iconKey={copiedMobileLink ? 'check' : 'copy'}>
                    {copiedMobileLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  </MorphIcon>
                  <span>{copiedMobileLink ? '已複製' : '複製手機端登入連結'}</span>
                </MotionButton>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-surface-2 border border-hairline flex items-start gap-2.5 text-[12px] text-ink-subtle">
              <Lock className="w-4 h-4 text-ink-tertiary shrink-0 mt-0.5" />
              <div>
                <div className="font-medium text-ink flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-ink-subtle" />
                  <span>手機端登入連結（尚未啟用）</span>
                </div>
                <div className="mt-0.5">登入 GitHub 後即可啟用此連結，手機開啟後直接自動登入並與電腦同步資料。</div>
              </div>
            </div>
          )}
        </div>
      </SpotlightCard>

      {/* Preferences & Web Version Check */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SpotlightCard className="p-5 space-y-3.5">
          <div className="text-[14px] font-medium text-ink">顯示與外觀偏好</div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-0.5 rounded-full bg-canvas border border-hairline">
              <button
                onClick={() => onUpdateSettings({ theme: 'black' })}
                className={`relative px-3 py-1.5 rounded-full text-[12px] flex items-center gap-1.5 cursor-pointer ${
                  settings.theme === 'black' ? 'text-white font-medium' : 'text-ink-subtle'
                }`}
              >
                {settings.theme === 'black' && (
                  <motion.span
                    layoutId="settings-theme-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-full bg-accent"
                  />
                )}
                <Moon className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">純黑底</span>
              </button>
              <button
                onClick={() => onUpdateSettings({ theme: 'light' })}
                className={`relative px-3 py-1.5 rounded-full text-[12px] flex items-center gap-1.5 cursor-pointer ${
                  settings.theme === 'light' ? 'text-white font-medium' : 'text-ink-subtle'
                }`}
              >
                {settings.theme === 'light' && (
                  <motion.span
                    layoutId="settings-theme-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-full bg-accent"
                  />
                )}
                <Sun className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">白底</span>
              </button>
            </div>

            <MotionButton
              onClick={() =>
                onUpdateSettings({
                  color_scheme: settings.color_scheme === 'us' ? 'tw' : 'us',
                })
              }
              className="px-3 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" />
              {settings.color_scheme === 'us' ? 'OKX 萊姆綠漲 / 洋紅跌' : 'OKX 洋紅漲 / 萊姆綠跌'}
            </MotionButton>
          </div>
        </SpotlightCard>

        {/* Cloud Web Version System Card */}
        <SpotlightCard className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[14px] font-medium text-ink">雲端系統版本檢查</div>
            <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-mono-num bg-surface-2 border border-hairline text-ink-muted">
              v{versionInfo?.currentVersion || CURRENT_VERSION}
            </span>
          </div>
          <div className="text-[12px] text-ink-subtle">
            {versionInfo?.checkError ? (
              <span className="text-[var(--market-down)]">{versionInfo.checkError}</span>
            ) : versionInfo?.hasUpdate ? (
              `發現新版本 v${versionInfo.latestVersion}，點擊即可清除快取並自動載入最新版本`
            ) : (
              `目前已是最新版本（v${versionInfo?.currentVersion || CURRENT_VERSION}）${
                lastVersionCheckAt ? ` · 上次檢查 ${formatRelativeTime(lastVersionCheckAt)}` : ''
              }`
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {versionInfo?.hasUpdate && (
              <button
                onClick={onTriggerUpdate}
                className="px-4 py-1.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" /> 更新至新版本 v{versionInfo.latestVersion}
              </button>
            )}
            <MotionButton
              disabled={checkingVersion}
              onClick={async () => {
                setCheckingVersion(true);
                await onCheckUpdate().finally(() => setCheckingVersion(false));
              }}
              className="px-3.5 py-1.5 rounded-full bg-surface-2 hover:bg-surface-3 border border-hairline text-[12px] text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCcw className={`w-3.5 h-3.5 ${checkingVersion ? 'animate-spin' : ''}`} />
              {checkingVersion ? '檢查中...' : '檢查新版本'}
            </MotionButton>
          </div>
        </SpotlightCard>
      </div>

      {/* Collapsed Advanced Modules (Click to enter sub-view with Slide Direction) */}
      <SpotlightCard className="divide-y divide-hairline overflow-hidden">
        <button
          onClick={() => goSubView('quotes')}
          className="w-full px-5 py-4 flex items-center justify-between hover:bg-surface-2 transition-colors text-left cursor-pointer btn-press"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-surface-2 border border-hairline flex items-center justify-center text-accent">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[13.5px] font-medium text-ink">公開即時報價引擎健康度</div>
              <div className="text-[11.5px] text-ink-subtle">
                {wsConnected ? `即時行情連線正常 (Crypto ${measuredIntervalMs}ms)` : '重連中'} · 管理報價源與推播頻率
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-ink-tertiary" />
        </button>

        <button
          onClick={() => goSubView('categories')}
          className="w-full px-5 py-4 flex items-center justify-between hover:bg-surface-2 transition-colors text-left cursor-pointer btn-press"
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
          onClick={() => goSubView('backup')}
          className="w-full px-5 py-4 flex items-center justify-between hover:bg-surface-2 transition-colors text-left cursor-pointer btn-press"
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
              <div className="text-[13.5px] font-medium text-ink">GitHub 跨裝置同步與手機連結設定</div>
              <div className="text-[11.5px] text-ink-subtle">
                {accountStatus.loggedIn
                  ? `已登入 @${accountStatus.username} · 手機端自動登入連結已啟用`
                  : '登入 GitHub 後可啟用跨裝置防衝突同步與手機自動登入連結'}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-ink-tertiary" />
        </button>
      </SpotlightCard>
    </div>
  );
  };

  return (
    <AnimatePresence mode="wait" custom={subDir} initial={false}>
      <motion.div
        key={subView}
        custom={subDir}
        initial={{ opacity: 0, x: subDir * 24 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -subDir * 24 }}
        transition={SPRING_SMOOTH}
      >
        {renderContent()}
      </motion.div>
    </AnimatePresence>
  );
};
