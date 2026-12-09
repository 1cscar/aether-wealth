import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Cloud, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { buildPersonalCloudUrl, cloudClient } from '../../sync/cloudClient';
import { AccountStatus, LocalAuthStatus, RuntimeMode } from '../../types';

interface InstallAppModalProps {
  open: boolean;
  runtimeMode: RuntimeMode;
  canNativeInstall: boolean;
  isIos: boolean;
  isStandalone: boolean;
  localAuth: LocalAuthStatus;
  accountStatus: AccountStatus;
  onPromptInstall: () => Promise<boolean>;
  onOpenCloudSyncModal: () => void;
  onClose: () => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  runtimeMode,
  canNativeInstall,
  isIos,
  isStandalone,
  localAuth,
  accountStatus,
  onPromptInstall,
  onOpenCloudSyncModal,
  onClose,
}) => {
  const [localUrl, setLocalUrl] = useState<string>('http://localhost:4000');
  const [pairingUrl, setPairingUrl] = useState<string>('');
  const [hasCloudSync, setHasCloudSync] = useState<boolean>(accountStatus.loggedIn);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const fallbackCloudUrl = buildPersonalCloudUrl(localAuth.username, localAuth.spaceId);
  const activeCloudUrl = pairingUrl || fallbackCloudUrl;

  useEffect(() => {
    if (!open) return;
    setHasCloudSync(accountStatus.loggedIn);

    if (runtimeMode === 'cloud') {
      setPairingUrl(cloudClient.buildPairingUrl(localAuth));
      return;
    }

    fetch('/api/network-info')
      .then((r) => r.json())
      .then((d) => {
        if (d.localUrl) setLocalUrl(d.localUrl);
      })
      .catch(() => {});

    fetch('/api/account/pairing-link')
      .then((r) => r.json())
      .then((d) => {
        if (d.pairingUrl) setPairingUrl(d.pairingUrl);
        if (typeof d.hasCloudSync === 'boolean') setHasCloudSync(d.hasCloudSync);
      })
      .catch(() => {});
  }, [open, runtimeMode, localAuth, accountStatus.loggedIn, accountStatus.lastSyncedAt]);

  if (!open) return null;

  const copyText = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 1800);
    } catch {
      // ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[var(--bg-scrim)] backdrop-blur-xs">
      <div className="w-full sm:max-w-md bg-surface-1 border border-hairline rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-ink">安裝為手機 / 平板 App</h3>
              <p className="text-[11.5px] text-ink-subtle">支援離線殼層與全螢幕獨立視窗</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-surface-3 text-ink-subtle hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-[13px]">
          {isStandalone ? (
            <div className="p-3.5 rounded-xl bg-accent-soft border border-accent/30 text-ink">
              目前已經以獨立 App 模式運行！
            </div>
          ) : canNativeInstall ? (
            <button
              onClick={async () => {
                const ok = await onPromptInstall();
                if (ok) onClose();
              }}
              className="w-full py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> 立即加入主畫面 / 安裝 App
            </button>
          ) : (
            <div className="p-4 rounded-xl bg-surface-2 border border-hairline space-y-2.5">
              <div className="font-medium text-ink">
                {isIos ? 'iPhone / iPad Safari 加入主畫面步驟：' : '手機 / 平板瀏覽器加入主畫面步驟：'}
              </div>
              {isIos ? (
                <ol className="list-decimal list-inside space-y-1.5 text-ink-muted text-[12.5px]">
                  <li className="flex items-center gap-1.5">
                    <span>1. 點擊瀏覽器底部或頂部的</span>
                    <Share className="w-3.5 h-3.5 inline text-accent" />
                    <span>「分享」按鈕</span>
                  </li>
                  <li>2. 向下滑動選擇「加入主畫面」</li>
                  <li>3. 點擊右上角「新增」，即可從桌面直接開啟</li>
                </ol>
              ) : (
                <ol className="list-decimal list-inside space-y-1.5 text-ink-muted text-[12.5px]">
                  <li>以 Chrome / Safari / Edge 開啟下方您的專屬連結</li>
                  <li>打開瀏覽器選單（⋮ 或分享圖示）</li>
                  <li>點擊「安裝應用程式」或「加到主畫面」</li>
                </ol>
              )}
            </div>
          )}

          {/* Desktop link */}
          <div className="space-y-2">
            <div className="text-[12px] font-medium text-ink-subtle">
              電腦端開啟連結（或雙擊專案內 AetherWealth.app）：
            </div>
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-2 border border-hairline">
              <span className="font-mono-num text-[12.5px] text-ink truncate">{localUrl}</span>
              <button
                onClick={() => copyText(localUrl)}
                className="px-2.5 py-1 rounded-full bg-surface-3 hover:bg-accent-soft text-[11.5px] text-ink-muted hover:text-ink flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedUrl === localUrl ? (
                  <>
                    <Check className="w-3 h-3 text-[var(--market-up)]" /> 已複製
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> 複製
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Personal 24h Cloud Pairing Link */}
          <div className="space-y-2.5">
            <div className="text-[12px] font-medium text-ink-subtle">
              您的專屬手機／平板 24 小時自動登入與同步連結（@{localAuth.username || 'user'}）：
            </div>
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-2 border border-hairline">
              <span className="font-mono-num text-[12px] text-ink truncate">{activeCloudUrl}</span>
              <button
                onClick={() => copyText(activeCloudUrl)}
                className="px-2.5 py-1 rounded-full bg-accent hover:bg-accent-hover text-[11.5px] text-white flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedUrl === activeCloudUrl ? (
                  <>
                    <Check className="w-3 h-3" /> 已複製
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> 複製自動登入同步連結
                  </>
                )}
              </button>
            </div>

            {hasCloudSync ? (
              <div className="p-2.5 rounded-xl bg-[var(--market-up-bg)] border border-[var(--market-up)]/30 text-[11.5px] text-[var(--market-up)] flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>✓ 開啟此連結即自動登入並 24 小時雙向同步（含私密同步金鑰，請勿外流）</span>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11.5px] text-amber-500 space-y-2">
                <div>
                  ✓ 開啟此連結即自動登入並帶入目前資產快照；若需電腦與手機隨時自動雙向同步，請先啟用雲端同步
                </div>
                <button
                  onClick={() => {
                    onClose();
                    onOpenCloudSyncModal();
                  }}
                  className="px-3 py-1.5 rounded-full bg-amber-500 text-black font-medium text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                >
                  <Cloud className="w-3.5 h-3.5" /> 開啟跨裝置雙向雲端同步
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
