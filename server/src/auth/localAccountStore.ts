import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../db/database.js';

export interface LocalAccountRecord {
  accountId: string;
  username: string;
  nickname: string;
  avatarDataUrl: string;
  passwordSalt: string;
  passwordHash: string;
  sessionToken: string;
  loggedIn: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LocalAuthStatus {
  hasAccount: boolean;
  loggedIn: boolean;
  accountId: string;
  spaceId: string;
  username: string;
  nickname: string;
  avatarDataUrl: string;
  storagePath: string;
  createdAt: string;
}

const ACCOUNT_FILE = path.join(DATA_DIR, 'local-account.json');

function deriveSpaceId(accountId: string, username: string): string {
  return crypto
    .createHash('sha256')
    .update(`${accountId}:${username.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 10);
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function verifyPassword(password: string, saltHex: string, expectedHashHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, saltHex), 'hex');
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function readAccountFile(): LocalAccountRecord | null {
  if (!fs.existsSync(ACCOUNT_FILE)) return null;
  try {
    const raw = fs.readFileSync(ACCOUNT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as LocalAccountRecord;
    if (parsed && parsed.accountId && parsed.username && parsed.passwordHash) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeAccountFile(rec: LocalAccountRecord): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(ACCOUNT_FILE, JSON.stringify(rec, null, 2), { mode: 0o600 });
  try {
    fs.chmodSync(ACCOUNT_FILE, 0o600);
  } catch {
    // ignore on Windows
  }
}

function toStatus(rec: LocalAccountRecord | null): LocalAuthStatus {
  if (!rec) {
    return {
      hasAccount: false,
      loggedIn: false,
      accountId: '',
      spaceId: '',
      username: '',
      nickname: '',
      avatarDataUrl: '',
      storagePath: ACCOUNT_FILE,
      createdAt: '',
    };
  }
  return {
    hasAccount: true,
    loggedIn: Boolean(rec.loggedIn && rec.sessionToken),
    accountId: rec.accountId,
    spaceId: deriveSpaceId(rec.accountId, rec.username),
    username: rec.username,
    nickname: rec.nickname || rec.username,
    avatarDataUrl: rec.avatarDataUrl || '',
    storagePath: ACCOUNT_FILE,
    createdAt: rec.createdAt,
  };
}

export const localAccountStore = {
  getStatus(): LocalAuthStatus {
    return toStatus(readAccountFile());
  },

  register(input: {
    username: string;
    password: string;
    nickname?: string;
    avatarDataUrl?: string;
  }): LocalAuthStatus {
    const existing = readAccountFile();
    if (existing) {
      throw new Error('此裝置已建立本機帳號，請直接登入');
    }

    const username = input.username.trim();
    const password = input.password;
    if (username.length < 2) throw new Error('帳號名稱至少需 2 個字元');
    if (password.length < 4) throw new Error('密碼至少需 4 個字元');

    const now = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const rec: LocalAccountRecord = {
      accountId: `local_${crypto.randomUUID()}`,
      username,
      nickname: (input.nickname || username).trim(),
      avatarDataUrl: input.avatarDataUrl || '',
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      sessionToken: crypto.randomBytes(24).toString('hex'),
      loggedIn: true,
      createdAt: now,
      updatedAt: now,
    };
    writeAccountFile(rec);
    return toStatus(rec);
  },

  login(input: { username: string; password: string }): LocalAuthStatus {
    const rec = readAccountFile();
    if (!rec) {
      throw new Error('尚未建立本機帳號，請先註冊建立');
    }
    const u = input.username.trim();
    if (u.toLowerCase() !== rec.username.toLowerCase()) {
      throw new Error('本機帳號不存在或名稱不符');
    }
    if (!verifyPassword(input.password, rec.passwordSalt, rec.passwordHash)) {
      throw new Error('密碼不正確');
    }
    rec.loggedIn = true;
    rec.sessionToken = crypto.randomBytes(24).toString('hex');
    rec.updatedAt = new Date().toISOString();
    writeAccountFile(rec);
    return toStatus(rec);
  },

  logout(): LocalAuthStatus {
    const rec = readAccountFile();
    if (rec) {
      rec.loggedIn = false;
      rec.sessionToken = '';
      rec.updatedAt = new Date().toISOString();
      writeAccountFile(rec);
    }
    return toStatus(rec);
  },

  updateProfile(input: {
    nickname?: string;
    avatarDataUrl?: string;
    currentPassword?: string;
    newPassword?: string;
  }): LocalAuthStatus {
    const rec = readAccountFile();
    if (!rec || !rec.loggedIn) {
      throw new Error('請先登入本機帳號');
    }
    if (input.nickname !== undefined) {
      const n = input.nickname.trim();
      if (n.length < 1) throw new Error('暱稱不可為空');
      rec.nickname = n;
    }
    if (input.avatarDataUrl !== undefined) {
      rec.avatarDataUrl = input.avatarDataUrl;
    }
    if (input.newPassword) {
      if (!input.currentPassword || !verifyPassword(input.currentPassword, rec.passwordSalt, rec.passwordHash)) {
        throw new Error('目前密碼驗證失敗，無法變更密碼');
      }
      if (input.newPassword.length < 4) {
        throw new Error('新密碼至少需 4 個字元');
      }
      const nextSalt = crypto.randomBytes(16).toString('hex');
      rec.passwordSalt = nextSalt;
      rec.passwordHash = hashPassword(input.newPassword, nextSalt);
    }
    rec.updatedAt = new Date().toISOString();
    writeAccountFile(rec);
    return toStatus(rec);
  },
};
