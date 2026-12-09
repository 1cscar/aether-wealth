import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { CLOUD_APP_URL } from '../../sync/cloudClient';

interface InstallAppModalProps {
  open: boolean;
  canNativeInstall: boolean;
  isIos: boolean;
  isStandalone: boolean;
  onPromptInstall: () => Promise<boolean>;
  onClose: () => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  canNativeInstall,
  isIos,
  isStandalone,
  onPromptInstall,
  onClose,
}) => {
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [localUrl, setLocalUrl] = useState<string>('http://localhost:4000');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch('/api/network-info')
      .then((r) => r.json())
      .then((d) => {
        setLanUrls(d.urls || []);
        if (d.localUrl) setLocalUrl(d.localUrl);
      })
      .catch(() => {});
  }, [open]);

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

  const currentUrl = typeof window !== 'undefined' ? window.location.origin : '';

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
                  <li>以 Chrome / Safari / Edge 開啟下方連結</li>
                  <li>打開瀏覽器選單（⋮ 或分享圖示）</li>
                  <li>點擊「安裝應用程式」或「加到主畫面」</li>
                </ol>
              )}
            </div>
          )}

          {/* Desktop & LAN Links */}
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

          <div className="space-y-2">
            <div className="text-[12px] font-medium text-ink-subtle">
              手機／平板 24 小時雲端連結（電腦關機時仍可開啟與登入同步）：
            </div>
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-2 border border-hairline">
              <span className="font-mono-num text-[12.5px] text-ink truncate">{CLOUD_APP_URL}</span>
              <button
                onClick={() => copyText(CLOUD_APP_URL)}
                className="px-2.5 py-1 rounded-full bg-surface-3 hover:bg-accent-soft text-[11.5px] text-ink-muted hover:text-ink flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedUrl === CLOUD_APP_URL ? (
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

          <div className="space-y-2">
            <div className="text-[12px] font-medium text-ink-subtle">
              手機／平板同一 Wi-Fi 開啟連結：
            </div>
            <div className="space-y-1.5">
              {(lanUrls.length > 0 ? lanUrls : [currentUrl]).map((url) => (
                <div
                  key={url}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-2 border border-hairline"
                >
                  <span className="font-mono-num text-[12.5px] text-ink truncate">{url}</span>
                  <button
                    onClick={() => copyText(url)}
                    className="px-2.5 py-1 rounded-full bg-surface-3 hover:bg-accent-soft text-[11.5px] text-ink-muted hover:text-ink flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedUrl === url ? (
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
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
