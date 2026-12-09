import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DATA_DIR } from '../db/database.js';

export interface StoredAccountCredentials {
  provider: 'github';
  token: string;
  username: string;
  name: string;
  avatarUrl: string;
  gistId: string;
  savedAt: string;
}

interface EncryptedEnvelope {
  v: 1;
  alg: 'aes-256-gcm';
  salt: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

const CREDENTIAL_FILE = path.join(DATA_DIR, 'account.enc.json');

function deriveMachineKey(saltHex: string): Buffer {
  const machineSeed = `${os.hostname()}::${os.homedir()}::${os.platform()}::aetherwealth-vault-v1`;
  return crypto.scryptSync(machineSeed, Buffer.from(saltHex, 'hex'), 32);
}

export function getCredentialFilePath(): string {
  return CREDENTIAL_FILE;
}

export function saveCredentials(creds: StoredAccountCredentials): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const iv = crypto.randomBytes(12);
  const key = deriveMachineKey(salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(creds);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: 'aes-256-gcm',
    salt,
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: encrypted.toString('hex'),
  };

  fs.writeFileSync(CREDENTIAL_FILE, JSON.stringify(envelope, null, 2), { mode: 0o600 });
  try {
    fs.chmodSync(CREDENTIAL_FILE, 0o600);
  } catch {
    // ignore chmod failure on Windows
  }
}

export function loadCredentials(): StoredAccountCredentials | null {
  if (!fs.existsSync(CREDENTIAL_FILE)) return null;
  try {
    const raw = fs.readFileSync(CREDENTIAL_FILE, 'utf8');
    const env = JSON.parse(raw) as EncryptedEnvelope;
    if (env.v !== 1 || env.alg !== 'aes-256-gcm') return null;
    const key = deriveMachineKey(env.salt);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(env.tag, 'hex'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(env.ciphertext, 'hex')),
      decipher.final(),
    ]);
    return JSON.parse(dec.toString('utf8')) as StoredAccountCredentials;
  } catch {
    return null;
  }
}

export function clearCredentials(): void {
  if (fs.existsSync(CREDENTIAL_FILE)) {
    fs.unlinkSync(CREDENTIAL_FILE);
  }
}
