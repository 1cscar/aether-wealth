import React, { useEffect, useState } from 'react';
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
  X,
} from 'lucide-react';
import { buildPersonalCloudUrl, cloudClient } from '../../sync/cloudClient';
import { AccountStatus, LocalAuthStatus, RuntimeMode } from '../../types';
import { formatRelativeTime } from '../../utils/format';

interface AccountSyncModalProps {
  open: boolean;
  runtimeMode: RuntimeMode;
  accountStatus: AccountStatus;
  localAuth: LocalAuthStatus;
  onClose: () => void;
  onLogin: (token: string) => Promise<AccountStatus>;
  onSyncNow: () => Promise<AccountStatus>;
  onLogout: () => Promise<void>;
}

const GITHUB_TOKEN_CREATE_URL =
  'https://github.com/settings/tokens/new?scopes=gist&description=AetherWealth%20Unified%20Sync';

export const AccountSyncModal: React.FC<AccountSyncModalProps> = ({
  open,
  runtimeMode,
  accountStatus,
  localAuth,
  onClose,
  onLogin,
  onSyncNow,
  onLogout,
}) => {
  const [tokenInput, setTokenInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pairingUrl, setPairingUrl] = useState('');

  useEffect(() => {
    if (!open) return;
    if (runtimeMode === 'cloud') {
      setPairingUrl(cloudClient.buildPairingUrl(localAuth));
      return;
    }
    fetch('/api/account/pairing-link')
      .then((r) => r.json())
      .then((d) => {
        if (d.pairingUrl) setPairingUrl(d.pairingUrl);
      })
      .catch(() => {});
  }, [open, runtimeMode, localAuth, accountStatus.loggedIn, accountStatus.lastSyncedAt]);

  if (!open) return null;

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

  const personalCloudUrl = pairingUrl || buildPersonalCloudUrl(localAuth.username, localAuth.spaceId);

  const copyCloudUrl = async () => {
    try {
      await navigator.clipboard.writeText(personalCloudUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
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
              <h3 className="text-[15px] font-semibold text-ink">統一帳號與跨裝置雲端同步</h3>
              <p className="text-[11.5px] text-ink-subtle">
                {runtimeMode === 'server'
                  ? '本機加密登入檔 + 私密 Secret Gist 防衝突雙向同步'
                  : '手機雲端模式 · 直連同一帳號私密空間（電腦關機仍可同步）'}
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
                  <span>使用同一 GitHub 帳號作為統一身份源</span>
                </div>
                <p className="text-[12px] text-ink-subtle leading-relaxed">
                  登入後，您的資產、交易、收支與設定會自動合併至該帳號專屬的
                  <strong className="text-ink"> 私密 Secret Gist</strong>（不公開、不進程式倉庫）。
                  電腦端將憑證以 <strong className="text-ink">AES-256-GCM 加密</strong>保存於系統本機登入檔，
                  即使電腦關機，手機端開啟連結登入同一個帳號即可零衝突同步。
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
                  1. 前往 GitHub 產生專屬同步金鑰（已預勾選僅限 gist 權限）
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-ink-subtle" />
              </a>

              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label className="block text-[12px] text-ink-subtle mb-1.5">
                    2. 貼上您的 GitHub Token 完成登入與本機加密保存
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
                  {busy ? '驗證與同步中...' : '登入並同步資產資料'}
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

              {/* Local Encrypted File Info */}
              <div className="p-3.5 rounded-xl bg-canvas border border-hairline space-y-1.5 text-[12px]">
                <div className="flex items-center gap-1.5 text-ink font-medium">
                  <Lock className="w-3.5 h-3.5 text-accent" />
                  <span>本機私密登入檔位置（絕不公開）</span>
                </div>
                <div className="font-mono-num text-[11px] text-ink-subtle break-all">
                  {accountStatus.credentialPath}
                </div>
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

          {/* Personal 24/7 Phone Cloud Link */}
          <div className="pt-3 border-t border-hairline space-y-2">
            <div className="text-[12px] font-medium text-ink-subtle">
              您的專屬手機／平板 24 小時自動登入與同步連結（依 @{localAuth.username || 'user'} 產生）：
            </div>
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-2 border border-hairline">
              <span className="font-mono-num text-[12px] text-ink truncate">{personalCloudUrl}</span>
              <button
                onClick={copyCloudUrl}
                className="px-2.5 py-1 rounded-full bg-surface-3 hover:bg-accent-soft text-[11.5px] text-ink-muted hover:text-ink flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3 h-3 text-[var(--market-up)]" /> 已複製
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> 複製自動登入同步連結
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
