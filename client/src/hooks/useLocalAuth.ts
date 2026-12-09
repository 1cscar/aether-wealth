import { useCallback, useEffect, useState } from 'react';
import { getActiveSpaceId, setActiveSpaceId } from '../sync/cloudClient';
import { LocalAuthStatus, RuntimeMode } from '../types';

interface StoredBrowserAccount {
  accountId: string;
  spaceId: string;
  username: string;
  nickname: string;
  avatarDataUrl: string;
  passwordHash: string;
  loggedIn: boolean;
  linkedFromUrl?: boolean;
  createdAt: string;
}

function getBrowserAccountKey(): string {
  return `aetherwealth_local_account_v1:${getActiveSpaceId()}`;
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return text;
}

function readBrowserAccount(): StoredBrowserAccount | null {
  try {
    const raw = localStorage.getItem(getBrowserAccountKey());
    return raw ? (JSON.parse(raw) as StoredBrowserAccount) : null;
  } catch {
    return null;
  }
}

function writeBrowserAccount(rec: StoredBrowserAccount): void {
  localStorage.setItem(getBrowserAccountKey(), JSON.stringify(rec));
}

function toBrowserStatus(rec: StoredBrowserAccount | null): LocalAuthStatus {
  if (!rec) {
    return {
      hasAccount: false,
      loggedIn: false,
      accountId: '',
      spaceId: getActiveSpaceId(),
      username: '',
      nickname: '',
      avatarDataUrl: '',
      storagePath: 'Browser LocalStorage (專屬空間本機儲存)',
      createdAt: '',
    };
  }
  return {
    hasAccount: true,
    loggedIn: rec.loggedIn,
    hasPassword: Boolean(rec.passwordHash),
    accountId: rec.accountId,
    spaceId: rec.spaceId || getActiveSpaceId(),
    username: rec.username,
    nickname: rec.nickname || rec.username,
    avatarDataUrl: rec.avatarDataUrl || '',
    storagePath: 'Browser LocalStorage (專屬空間本機儲存)',
    createdAt: rec.createdAt,
  };
}

export function useLocalAuth(runtimeMode: RuntimeMode) {
  const [authStatus, setAuthStatus] = useState<LocalAuthStatus>({
    hasAccount: false,
    loggedIn: false,
    accountId: '',
    spaceId: '',
    username: '',
    nickname: '',
    avatarDataUrl: '',
    storagePath: '',
    createdAt: '',
  });
  const [authLoading, setAuthLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    if (runtimeMode === 'detecting') return;
    if (runtimeMode === 'cloud') {
      const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const urlUsername = urlParams?.get('u')?.trim() || '';
      const urlSpace = urlParams?.get('space')?.trim() || '';
      if (urlSpace && /^[a-zA-Z0-9_-]{4,32}$/.test(urlSpace)) {
        setActiveSpaceId(urlSpace);
      }

      let rec = readBrowserAccount();
      if (urlUsername && urlSpace && !rec) {
        rec = {
          accountId: `paired_${urlSpace}`,
          spaceId: urlSpace,
          username: urlUsername,
          nickname: urlUsername,
          avatarDataUrl: '',
          passwordHash: '',
          loggedIn: true,
          linkedFromUrl: true,
          createdAt: new Date().toISOString(),
        };
        writeBrowserAccount(rec);
      } else if (
        rec &&
        !rec.loggedIn &&
        !rec.passwordHash &&
        urlUsername &&
        rec.username.toLowerCase() === urlUsername.toLowerCase()
      ) {
        rec.loggedIn = true;
        writeBrowserAccount(rec);
      }

      setAuthStatus(toBrowserStatus(rec));
      setAuthLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/local-auth/status');
      const data = (await res.json()) as LocalAuthStatus;
      setAuthStatus(data);
    } finally {
      setAuthLoading(false);
    }
  }, [runtimeMode]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const registerLocal = useCallback(
    async (input: { username: string; password: string; nickname?: string; avatarDataUrl?: string }) => {
      if (runtimeMode === 'cloud') {
        if (readBrowserAccount()) throw new Error('此裝置已建立本機帳號，請直接登入');
        const username = input.username.trim();
        if (username.length < 2) throw new Error('帳號名稱至少需 2 個字元');
        if (input.password.length < 4) throw new Error('密碼至少需 4 個字元');
        const accountId = `local_${Date.now()}`;
        const urlSpace = getActiveSpaceId();
        const spaceId =
          urlSpace !== 'default'
            ? urlSpace
            : (await sha256Hex(`${accountId}:${username.toLowerCase()}`)).slice(0, 10);
        setActiveSpaceId(spaceId);
        const rec: StoredBrowserAccount = {
          accountId,
          spaceId,
          username,
          nickname: (input.nickname || username).trim(),
          avatarDataUrl: input.avatarDataUrl || '',
          passwordHash: await sha256Hex(`${username}:${input.password}`),
          loggedIn: true,
          createdAt: new Date().toISOString(),
        };
        writeBrowserAccount(rec);
        const st = toBrowserStatus(rec);
        setAuthStatus(st);
        return st;
      }

      const res = await fetch('/api/local-auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '建立帳號失敗');
      setAuthStatus(data);
      return data as LocalAuthStatus;
    },
    [runtimeMode],
  );

  const loginLocal = useCallback(
    async (input: { username: string; password: string }) => {
      if (runtimeMode === 'cloud') {
        const rec = readBrowserAccount();
        if (!rec) throw new Error('尚未建立本機帳號');
        if (input.username.trim().toLowerCase() !== rec.username.toLowerCase()) {
          throw new Error('帳號名稱不符');
        }
        if (rec.passwordHash) {
          const hash = await sha256Hex(`${rec.username}:${input.password}`);
          if (hash !== rec.passwordHash) throw new Error('密碼不正確');
        }
        rec.loggedIn = true;
        writeBrowserAccount(rec);
        const st = toBrowserStatus(rec);
        setAuthStatus(st);
        return st;
      }

      const res = await fetch('/api/local-auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '登入失敗');
      setAuthStatus(data);
      return data as LocalAuthStatus;
    },
    [runtimeMode],
  );

  const logoutLocal = useCallback(async () => {
    if (runtimeMode === 'cloud') {
      const rec = readBrowserAccount();
      if (rec) {
        rec.loggedIn = false;
        writeBrowserAccount(rec);
      }
      setAuthStatus(toBrowserStatus(rec));
      return;
    }

    const res = await fetch('/api/local-auth/logout', { method: 'POST' });
    const data = (await res.json()) as LocalAuthStatus;
    setAuthStatus(data);
  }, [runtimeMode]);

  const updateProfile = useCallback(
    async (input: {
      nickname?: string;
      avatarDataUrl?: string;
      currentPassword?: string;
      newPassword?: string;
    }) => {
      if (runtimeMode === 'cloud') {
        const rec = readBrowserAccount();
        if (!rec || !rec.loggedIn) throw new Error('請先登入');
        if (input.nickname !== undefined) rec.nickname = input.nickname.trim() || rec.username;
        if (input.avatarDataUrl !== undefined) rec.avatarDataUrl = input.avatarDataUrl;
        if (input.newPassword) {
          if (rec.passwordHash) {
            const curHash = await sha256Hex(`${rec.username}:${input.currentPassword || ''}`);
            if (curHash !== rec.passwordHash) throw new Error('目前密碼不正確');
          }
          rec.passwordHash = await sha256Hex(`${rec.username}:${input.newPassword}`);
        }
        writeBrowserAccount(rec);
        const st = toBrowserStatus(rec);
        setAuthStatus(st);
        return st;
      }

      const res = await fetch('/api/local-auth/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '更新失敗');
      setAuthStatus(data);
      return data as LocalAuthStatus;
    },
    [runtimeMode],
  );

  return {
    authStatus,
    authLoading,
    registerLocal,
    loginLocal,
    logoutLocal,
    updateProfile,
    refreshAuth,
  };
}
