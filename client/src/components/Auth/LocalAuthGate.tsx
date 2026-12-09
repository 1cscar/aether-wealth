import React, { useState } from 'react';
import { Activity, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { LocalAuthStatus } from '../../types';

interface LocalAuthGateProps {
  authStatus: LocalAuthStatus;
  onRegister: (input: {
    username: string;
    password: string;
    nickname?: string;
    avatarDataUrl?: string;
  }) => Promise<LocalAuthStatus>;
  onLogin: (input: { username: string; password: string }) => Promise<LocalAuthStatus>;
}

const PRESET_AVATARS = [
  'https://api.dicebear.com/9.x/shapes/svg?seed=aether1',
  'https://api.dicebear.com/9.x/shapes/svg?seed=aether2',
  'https://api.dicebear.com/9.x/shapes/svg?seed=aether3',
  'https://api.dicebear.com/9.x/shapes/svg?seed=aether4',
];

export const LocalAuthGate: React.FC<LocalAuthGateProps> = ({
  authStatus,
  onRegister,
  onLogin,
}) => {
  const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const urlUsername = urlParams?.get('u')?.trim() || '';
  const urlSpace = urlParams?.get('space')?.trim() || '';

  const isRegister = !authStatus.hasAccount;
  const requiresPassword = isRegister || authStatus.hasPassword !== false;
  const [username, setUsername] = useState(authStatus.username || urlUsername);
  const [nickname, setNickname] = useState(urlUsername);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatarDataUrl, setAvatarDataUrl] = useState(PRESET_AVATARS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setError('頭像圖片請小於 1MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isRegister && password !== confirmPassword) {
      setError('兩次輸入的密碼不一致');
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await onRegister({
          username: username.trim(),
          password,
          nickname: nickname.trim() || username.trim(),
          avatarDataUrl,
        });
      } else {
        await onLogin({
          username: username.trim() || authStatus.username,
          password,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失敗');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-4">
      <div className="w-full max-w-md surface-card p-6 md:p-8 space-y-6">
        {/* Brand Header */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent flex items-center justify-center shadow-[0_0_24px_rgba(94,106,210,0.3)]">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-[17px] font-semibold text-ink tracking-[-0.02em]">
              AetherWealth
            </div>
            <div className="text-[11.5px] text-ink-subtle">
              {isRegister ? '建立您的本機專屬帳戶' : '歡迎回來，請解鎖本機帳戶'}
            </div>
          </div>
        </div>

        {/* Security Assurance */}
        <div className="p-3.5 rounded-xl bg-surface-2 border border-hairline flex items-start gap-2.5 text-[12px] text-ink-subtle leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-accent shrink-0 mt-0.5" />
          <span>
            此帳戶與密碼<strong className="text-ink">僅儲存於您目前的本機裝置</strong>
            ，絕不上傳公開倉庫，並作為此裝置的唯一識別來源。
            {urlSpace && urlSpace !== 'default' && (
              <span className="block mt-1 font-mono-num text-[11px] text-accent">
                目前位於專屬空間：{urlUsername ? `@${urlUsername} · ` : ''}
                {urlSpace}
              </span>
            )}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegister && (
            <div className="flex items-center gap-4">
              <img
                src={avatarDataUrl}
                alt="Avatar"
                className="w-14 h-14 rounded-2xl border border-hairline bg-surface-2 object-cover shrink-0"
              />
              <div className="space-y-1.5 flex-1">
                <div className="text-[11.5px] text-ink-subtle">選擇預設頭像或上傳圖片</div>
                <div className="flex items-center gap-2">
                  {PRESET_AVATARS.map((url) => (
                    <button
                      type="button"
                      key={url}
                      onClick={() => setAvatarDataUrl(url)}
                      className={`w-7 h-7 rounded-lg overflow-hidden border cursor-pointer ${
                        avatarDataUrl === url ? 'border-accent ring-2 ring-accent/40' : 'border-hairline'
                      }`}
                    >
                      <img src={url} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                  <label className="px-2.5 py-1 rounded-full bg-surface-3 text-[11px] text-ink-muted hover:text-ink cursor-pointer">
                    上傳
                    <input type="file" accept="image/*" className="hidden" onChange={handleFileAvatar} />
                  </label>
                </div>
              </div>
            </div>
          )}

          {!isRegister && authStatus.avatarDataUrl && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-2 border border-hairline">
              <img
                src={authStatus.avatarDataUrl}
                alt={authStatus.nickname}
                className="w-11 h-11 rounded-xl border border-hairline object-cover"
              />
              <div>
                <div className="text-[14px] font-semibold text-ink">{authStatus.nickname}</div>
                <div className="text-[11.5px] font-mono-num text-ink-subtle">
                  @{authStatus.username}
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-[12px] text-ink-subtle mb-1.5">
              {isRegister ? '建立本機帳號' : '本機帳號'}
            </label>
            <input
              type="text"
              required
              value={username || authStatus.username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="例如 alex"
              className="w-full px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13.5px] text-ink"
            />
          </div>

          {isRegister && (
            <div>
              <label className="block text-[12px] text-ink-subtle mb-1.5">顯示暱稱（選填）</label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="例如 Alex Chen"
                className="w-full px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13.5px] text-ink"
              />
            </div>
          )}

          {requiresPassword && (
            <div>
              <label className="block text-[12px] text-ink-subtle mb-1.5">密碼</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="請輸入密碼（至少 4 碼）"
                className="w-full px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13.5px] text-ink"
              />
            </div>
          )}

          {isRegister && (
            <div>
              <label className="block text-[12px] text-ink-subtle mb-1.5">確認密碼</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="再次輸入密碼"
                className="w-full px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline focus:border-accent outline-none text-[13.5px] text-ink"
              />
            </div>
          )}

          {error && (
            <div className="px-3.5 py-2 rounded-xl bg-[var(--market-down-bg)] text-[12.5px] text-[var(--market-down)]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-full bg-accent hover:bg-accent-hover text-white text-[13.5px] font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isRegister ? <UserCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>
              {submitting
                ? '驗證中...'
                : isRegister
                  ? '建立本機帳號並進入系統'
                  : !requiresPassword
                    ? '以專屬連結重新進入'
                    : '登入進入系統'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
