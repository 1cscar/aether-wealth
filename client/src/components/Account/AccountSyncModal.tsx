import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { cloudClient } from '../../sync/cloudClient';
import { AccountStatus } from '../../types';
import { formatRelativeTime } from '../../utils/format';

interface AccountSyncModalProps {
  open: boolean;
  accountStatus: AccountStatus;
  onClose: () => void;
  onLogin: (token: string) => Promise<AccountStatus>;
  onSyncNow: () => Promise<AccountStatus>;
  onLogout: () => Promise<void>;
}

const GITHUB_TOKEN_CREATE_URL =
  'https://github.com/settings/tokens/new?scopes=gist&description=AetherWealth%20Unified%20Sync';

export const AccountSyncModal: React.FC<AccountSyncModalProps> = ({
  open,
  accountStatus,
  onClose,
  onLogin,
  onSyncNow,
  onLogout,
}) => {
  const [tokenInput, setTokenInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!open) return null;

  const mobileLoginUrl = accountStatus.loggedIn ? cloudClient.buildGithubPairingUrl() : null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onLogin(tokenInput.trim());
      setTokenInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '登入失敗');
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSyncNow();
    } catch (err) {
      setError(err instanceof Error ? err.message : '同步失敗');
    } finally {
      setBusy(false);
    }
  };

  const copyMobileUrl = async () => {
    if (!mobileLoginUrl) return;
    try {
      await navigator.clipboard.writeText(mobileLoginUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--bg-scrim)] backdrop-blur-xs">
      <div className="w-full sm:max-w-lg bg-surface-1 border border-hairline rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 md:px-6 py-4 border-b border-hairline flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
              <Cloud className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-ink">GitHub 帳號登入與跨裝置同步</h3>
              <p className="text-[11.5px] text-ink-subtle">
                可不登入直接使用；登入 GitHub 後自動啟用私密 Gist 同步與手機端登入連結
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

        <div className="p-5 md:p-6 space-y-4 overflow-y-auto text-[13px]">
          {!accountStatus.loggedIn ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-surface-2 border border-hairline space-y-2">
                <div className="flex items-center gap-2 font-medium text-ink">
                  <ShieldCheck className="w-4 h-4 text-accent" />
                  <span>統一 GitHub 帳號源（選用）</span>
                </div>
                <p className="text-[12px] text-ink-subtle leading-relaxed">
                  不登入時您的資產仍可安心存於目前瀏覽器。登入 GitHub 後，系統會將資產、交易與設定合併至您專屬的
                  <strong className="text-ink"> 私密 Secret Gist</strong>，並解鎖下方「手機端專屬自動登入連結」，手機開啟即可跨裝置零衝突同步。
                </p>
              </div>

              <a
                href={GITHUB_TOKEN_CREATE_URL}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2.5 px-4 rounded-xl bg-surface-2 hover:bg-surface-3 border border-hairline-strong text-ink flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2 text-[12.5px] font-medium">
                  <KeyRound className="w-4 h-4 text-accent" />
                  1. 前往 GitHub 產生同步金鑰（僅勾選 gist 權限）
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-ink-subtle" />
              </a>

              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label className="block text-[12px] text-ink-subtle mb-1.5">
                    2. 貼上 GitHub Token 完成登入
                  </label>
                  <input
                    type="password"
                    required
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="ghp_... 或 github_pat_..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13px] font-mono-num text-ink"
                  />
                </div>

                {error && (
                  <div className="px-3.5 py-2 rounded-xl bg-[var(--market-down-bg)] text-[12px] text-[var(--market-down)]">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || !tokenInput.trim()}
                  className="w-full py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {busy ? '驗證與同步中...' : '登入 GitHub 並同步資料'}
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-4">
              {/* User Card */}
              <div className="p-4 rounded-xl bg-surface-2 border border-hairline flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {accountStatus.avatarUrl ? (
                    <img
                      src={accountStatus.avatarUrl}
                      alt={accountStatus.username}
                      className="w-10 h-10 rounded-full border border-hairline shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-accent text-white flex items-center justify-center font-semibold">
                      {accountStatus.username.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-ink truncate">
                      <span>{accountStatus.name || accountStatus.username}</span>
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--market-up)] shrink-0" />
                    </div>
                    <div className="text-[11.5px] font-mono-num text-ink-subtle truncate">
                      @{accountStatus.username} · Secret Gist {accountStatus.gistId.slice(0, 8)}...
                    </div>
                  </div>
                </div>

                <button
                  onClick={onLogout}
                  className="px-3 py-1.5 rounded-full bg-[var(--market-down-bg)] text-[var(--market-down)] text-[12px] flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" /> 登出
                </button>
              </div>

              {/* Sync Stats */}
              <div className="p-3.5 rounded-xl bg-surface-2 border border-hairline flex items-center justify-between text-[12px]">
                <div>
                  <div className="text-ink-subtle">上次防衝突同步</div>
                  <div className="text-ink font-mono-num mt-0.5">
                    {accountStatus.lastSyncedAt
                      ? formatRelativeTime(accountStatus.lastSyncedAt)
                      : '準備就緒'}
                  </div>
                </div>
                {accountStatus.lastStats && (
                  <div className="text-right font-mono-num text-ink-muted">
                    <div>
                      {accountStatus.lastStats.holdingsCount} 持倉 ·{' '}
                      {accountStatus.lastStats.transactionsCount} 紀錄
                    </div>
                    <div className="text-[11px] text-[var(--market-up)]">
                      已合併解決 {accountStatus.lastStats.conflictsResolved} 筆差異
                    </div>
                  </div>
                )}
              </div>

              {(error || accountStatus.lastError) && (
                <div className="px-3.5 py-2 rounded-xl bg-[var(--market-down-bg)] text-[12px] text-[var(--market-down)]">
                  {error || accountStatus.lastError}
                </div>
              )}

              <button
                onClick={handleSync}
                disabled={busy || accountStatus.syncing}
                className="w-full py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${busy || accountStatus.syncing ? 'animate-spin' : ''}`} />
                <span>{busy || accountStatus.syncing ? '正在雙向合併同步...' : '立即雙向防衝突同步'}</span>
              </button>
            </div>
          )}

          {/* Mobile Login Link (Strictly Gated Behind GitHub Login) */}
          <div className="pt-3 border-t border-hairline space-y-2">
            {mobileLoginUrl ? (
              <>
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                  <Smartphone className="w-3.5 h-3.5 text-[var(--market-up)]" />
                  <span>手機端專屬自動登入連結（已隨 GitHub 登入啟用）：</span>
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-2 border border-hairline">
                  <span className="font-mono-num text-[12px] text-ink truncate">{mobileLoginUrl}</span>
                  <button
                    onClick={copyMobileUrl}
                    className="px-2.5 py-1 rounded-full bg-accent hover:bg-accent-hover text-[11.5px] text-white flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3 h-3" /> 已複製
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> 複製手機端登入連結
                      </>
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-ink-tertiary">
                  提示：此連結內含私密同步金鑰，手機瀏覽器開啟後即會自動登入並雙向同步資料，請勿分享給他人。
                </p>
              </>
            ) : (
              <div className="p-3.5 rounded-xl bg-surface-2 border border-hairline flex items-start gap-2.5 text-[12px] text-ink-subtle">
                <Lock className="w-4 h-4 text-ink-tertiary shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-ink">手機端登入連結（尚未啟用）</div>
                  <div className="mt-0.5">請先使用 GitHub 登入後即可啟用此連結，手機開啟即可自動登入同步。</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
