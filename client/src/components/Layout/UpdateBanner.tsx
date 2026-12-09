import React, { useState } from 'react';
import { ArrowUpCircle, Loader2, X } from 'lucide-react';
import { RuntimeMode, VersionCheckResult } from '../../types';

interface UpdateBannerProps {
  versionInfo: VersionCheckResult | null;
  runtimeMode: RuntimeMode;
  onDismiss: () => void;
}

export const UpdateBanner: React.FC<UpdateBannerProps> = ({
  versionInfo,
  runtimeMode,
  onDismiss,
}) => {
  const [updating, setUpdating] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!versionInfo?.hasUpdate) return null;

  const handleUpdate = async () => {
    if (runtimeMode === 'cloud') {
      window.location.reload();
      return;
    }

    setUpdating(true);
    setError(null);
    setStatusText(`正在下載 v${versionInfo.latestVersion} 更新套件...`);

    try {
      const res = await fetch('/api/version/update', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '自動更新失敗');
      }
      setStatusText('更新完成，正在重啟應用程式並載入新版介面...');

      // Poll /health until new server process is back online
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 700));
        try {
          const h = await fetch('/health');
          if (h.ok) {
            const hd = (await h.json()) as { version?: string };
            if (hd.version) {
              window.location.reload();
              return;
            }
          }
        } catch {
          // wait while restarting
        }
      }
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新失敗');
      setUpdating(false);
    }
  };

  return (
    <>
      <div className="px-4 py-2.5 bg-accent-soft border-b border-accent/30 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
        <div className="flex items-center gap-2 text-ink">
          <ArrowUpCircle className="w-4 h-4 text-accent shrink-0" />
          <span>
            發現新版本 <strong className="font-mono-num">v{versionInfo.latestVersion}</strong>
            （目前版本 v{versionInfo.currentVersion}）
          </span>
          {error && <span className="text-[var(--market-down)] ml-2">{error}</span>}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleUpdate}
            disabled={updating}
            className="px-3.5 py-1 rounded-full bg-accent hover:bg-accent-hover text-white text-[12px] font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {updating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUpCircle className="w-3.5 h-3.5" />}
            <span>{updating ? '更新重啟中...' : '更新至新版本'}</span>
          </button>
          <button
            onClick={onDismiss}
            className="p-1 rounded-full text-ink-subtle hover:text-ink cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {updating && (
        <div className="fixed inset-0 z-[70] bg-[var(--bg-scrim)] backdrop-blur-sm flex items-center justify-center p-4">
          <div className="surface-card p-6 max-w-sm w-full text-center space-y-3">
            <Loader2 className="w-8 h-8 text-accent animate-spin mx-auto" />
            <div className="text-[15px] font-semibold text-ink">正在更新 AetherWealth</div>
            <div className="text-[12.5px] text-ink-subtle">{statusText}</div>
          </div>
        </div>
      )}
    </>
  );
};
