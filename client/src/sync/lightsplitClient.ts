import { LightsplitExpense, LightsplitLedger, LightsplitStatus } from '../types';

const LIGHTSPLIT_BASE = 'https://api.lightsplit.com';
const MCP_ENDPOINT = `${LIGHTSPLIT_BASE}/mcp`;
const REGISTER_ENDPOINT = `${LIGHTSPLIT_BASE}/oauth/register`;
const AUTHORIZE_ENDPOINT = `${LIGHTSPLIT_BASE}/oauth/authorize`;
const TOKEN_ENDPOINT = `${LIGHTSPLIT_BASE}/oauth/token`;
const REVOKE_ENDPOINT = `${LIGHTSPLIT_BASE}/oauth/revoke`;

const AUTH_STORAGE_KEY = 'aetherwealth_lightsplit_auth_v1';
const PENDING_STORAGE_KEY = 'aetherwealth_lightsplit_pending_v1';

interface StoredLightsplitAuth {
  clientId: string;
  redirectUri: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userLabel: string;
  selectedLedger: { id: string; name: string };
}

interface PendingOAuthState {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  createdAt: number;
}

export interface McpToolDef {
  name: string;
  description?: string;
  inputSchema?: {
    type?: string;
    properties?: Record<string, { type?: string; description?: string; enum?: string[] }>;
    required?: string[];
  };
}

export interface LightsplitDebugInfo {
  tools: string[];
  ledgersTool: string;
  expensesTool: string;
  rawLedgersText: string;
  rawExpensesText: string;
}

const WRITE_TOOL_RE =
  /^(add|create|new|post|put|update|edit|patch|modify|delete|remove|destroy|settle|pay|invite|join|leave|archive|rename)_?/i;

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function randomBase64Url(byteLen: number): string {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return bytesToBase64Url(arr);
}

async function sha256Base64Url(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return bytesToBase64Url(new Uint8Array(buf));
}

function loadAuth(): StoredLightsplitAuth {
  const empty: StoredLightsplitAuth = {
    clientId: '',
    redirectUri: '',
    accessToken: '',
    refreshToken: '',
    expiresAt: 0,
    userLabel: '',
    selectedLedger: { id: '', name: '' },
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return empty;
    return { ...empty, ...(JSON.parse(raw) as Partial<StoredLightsplitAuth>) };
  } catch {
    return empty;
  }
}

function saveAuth(patch: Partial<StoredLightsplitAuth>): StoredLightsplitAuth {
  const next = { ...loadAuth(), ...patch };
  if (typeof window !== 'undefined') {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

function loadPending(): PendingOAuthState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PENDING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingOAuthState;
    if (Date.now() - parsed.createdAt > 15 * 60_000) {
      localStorage.removeItem(PENDING_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function savePending(pending: PendingOAuthState | null): void {
  if (typeof window === 'undefined') return;
  if (!pending) localStorage.removeItem(PENDING_STORAGE_KEY);
  else localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(pending));
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function extractTextFromMcpResult(result: unknown): string {
  if (!result || typeof result !== 'object') return String(result ?? '');
  const r = result as { content?: Array<{ type?: string; text?: string }> };
  if (Array.isArray(r.content)) {
    return r.content
      .filter((c) => typeof c?.text === 'string')
      .map((c) => c.text)
      .join('\n');
  }
  return JSON.stringify(result, null, 2);
}

function assertMcpNotError(result: unknown): void {
  if (isPlainObject(result) && result.isError === true) {
    const msg = extractTextFromMcpResult(result).trim();
    throw new Error(msg || 'Lightsplit MCP 回傳錯誤');
  }
}

/**
 * Safely parses JSON from an MCP tool result ONLY when the payload is an actual
 * JSON object or array of objects (never accidental prose matches like "[1]").
 */
export function tryParseStructuredPayload(result: unknown): unknown {
  if (!isPlainObject(result)) return null;
  const r = result as {
    structuredContent?: unknown;
    content?: Array<{ type?: string; text?: string }>;
  };

  if (r.structuredContent !== undefined && r.structuredContent !== null) {
    return r.structuredContent;
  }

  if (!Array.isArray(r.content)) return null;

  for (const item of r.content) {
    if (typeof item?.text !== 'string') continue;
    const trimmed = item.text.trim();
    if (!trimmed) continue;

    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        const parsed = JSON.parse(trimmed);
        if (isPlainObject(parsed) || (Array.isArray(parsed) && parsed.every(isPlainObject))) {
          return parsed;
        }
      } catch {
        // continue
      }
    }

    const fenced = trimmed.match(/```json\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        const parsed = JSON.parse(fenced[1].trim());
        if (isPlainObject(parsed) || (Array.isArray(parsed) && parsed.every(isPlainObject))) {
          return parsed;
        }
      } catch {
        // continue
      }
    }
  }

  return null;
}

function findObjectArray(
  root: unknown,
  preferredKeys: string[],
  depth = 0,
): Array<Record<string, unknown>> | null {
  if (depth > 4 || root === null || root === undefined) return null;

  if (Array.isArray(root)) {
    const objs = root.filter(isPlainObject);
    return objs.length > 0 ? objs : root.length === 0 ? [] : null;
  }

  if (!isPlainObject(root)) return null;

  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(root)) {
    lowerMap.set(k.toLowerCase(), v);
  }

  for (const key of preferredKeys) {
    const candidate = lowerMap.get(key.toLowerCase());
    if (Array.isArray(candidate)) {
      const objs = candidate.filter(isPlainObject);
      if (objs.length > 0) return objs;
      if (candidate.length === 0) return [];
    }
  }

  for (const wrapper of [...preferredKeys, 'data', 'result', 'payload', 'response', 'body', 'group', 'ledger']) {
    const child = lowerMap.get(wrapper.toLowerCase());
    if (isPlainObject(child)) {
      const nested = findObjectArray(child, preferredKeys, depth + 1);
      if (nested !== null) return nested;
    }
  }

  for (const v of Object.values(root)) {
    if (Array.isArray(v)) {
      const objs = v.filter(isPlainObject);
      if (objs.length > 0) return objs;
    }
  }

  return null;
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    if (isPlainObject(val)) {
      const inner =
        (typeof val.name === 'string' && val.name) ||
        (typeof val.displayName === 'string' && val.displayName) ||
        (typeof val.display_name === 'string' && val.display_name) ||
        (typeof val.title === 'string' && val.title) ||
        (typeof val.label === 'string' && val.label) ||
        (typeof val.nickname === 'string' && val.nickname) ||
        (typeof val.code === 'string' && val.code);
      if (inner && inner.trim()) return inner.trim();
    }
  }
  return '';
}

function parseNumericAmount(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[,$\sA-Za-z]/g, '');
    if (!cleaned || cleaned === '-' || cleaned === '.') return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  if (isPlainObject(val)) {
    return (
      parseNumericAmount(val.amount) ??
      parseNumericAmount(val.value) ??
      parseNumericAmount(val.total) ??
      (typeof val.cents === 'number' ? val.cents / 100 : null)
    );
  }
  return null;
}

function normalizeIsoDate(raw: string): string {
  if (!raw) return '';
  const iso = raw.match(/\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  const slash = raw.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (slash) {
    return `${slash[1]}-${slash[2].padStart(2, '0')}-${slash[3].padStart(2, '0')}`;
  }
  const ts = Date.parse(raw);
  if (!Number.isNaN(ts)) return new Date(ts).toISOString().slice(0, 10);
  return '';
}

export function parseLedgersFromText(rawText: string): LightsplitLedger[] {
  const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);
  const out: LightsplitLedger[] = [];
  const seenIds = new Set<string>();

  for (const line of lines) {
    const idMatch = line.match(/(?:group_?id|ledger_?id|book_?id|id)\s*[:=]\s*`?([a-zA-Z0-9_-]{2,64})`?/i);
    if (!idMatch) continue;
    const id = idMatch[1];
    if (seenIds.has(id)) continue;

    let name = '';
    const boldMatch = line.match(/\*\*([^*]+)\*\*/);
    if (boldMatch?.[1]) {
      name = boldMatch[1].trim();
    } else {
      name = line
        .replace(/^[-*•\d.)\s]+/, '')
        .replace(/\(.*$/, '')
        .replace(/\[.*$/, '')
        .replace(/`[^`]+`/g, '')
        .replace(/[-:|]+$/, '')
        .trim();
    }
    if (!name) continue;

    const curMatch = line.match(/\b(TWD|USD|JPY|EUR|HKD|KRW|GBP|AUD|SGD|CNY|USDT)\b/);
    const memberMatch = line.match(/(\d+)\s*(?:members?|位成員|人)/i);

    seenIds.add(id);
    out.push({
      id,
      name,
      currency: curMatch ? curMatch[1] : 'TWD',
      memberCount: memberMatch ? Number(memberMatch[1]) : undefined,
    });
  }

  return out;
}

export function parseLedgersFromMcpResult(result: unknown): {
  ledgers: LightsplitLedger[];
  rawText: string;
} {
  const rawText = extractTextFromMcpResult(result);
  const parsed = tryParseStructuredPayload(result);
  const arr = findObjectArray(parsed, [
    'groups',
    'ledgers',
    'books',
    'accounts',
    'wallets',
    'items',
    'list',
    'data',
  ]);

  if (arr && arr.length > 0) {
    const mapped: LightsplitLedger[] = [];
    for (const g of arr) {
      const id = pickString(g, [
        'id',
        'group_id',
        'groupId',
        'ledger_id',
        'ledgerId',
        'book_id',
        'bookId',
        '_id',
        'uuid',
      ]);
      const name = pickString(g, [
        'name',
        'group_name',
        'groupName',
        'title',
        'ledger_name',
        'ledgerName',
        'book_name',
        'bookName',
        'label',
      ]);
      if (!id && !name) continue;
      const currency =
        pickString(g, [
          'currency',
          'default_currency',
          'defaultCurrency',
          'base_currency',
          'baseCurrency',
          'currency_code',
          'currencyCode',
        ]) || 'TWD';
      const memberCount =
        typeof g.member_count === 'number'
          ? g.member_count
          : typeof g.memberCount === 'number'
            ? g.memberCount
            : Array.isArray(g.members)
              ? g.members.length
              : undefined;
      const description = typeof g.description === 'string' ? g.description : undefined;

      mapped.push({
        id: id || name,
        name: name || id,
        currency: currency.toUpperCase(),
        memberCount,
        description,
      });
    }
    if (mapped.length > 0) {
      return { ledgers: mapped, rawText };
    }
  }

  const textLedgers = parseLedgersFromText(rawText);
  return { ledgers: textLedgers, rawText };
}

export function parseExpensesFromMcpResult(
  result: unknown,
  defaultCurrency = 'TWD',
): {
  expenses: LightsplitExpense[];
  rawSummary: string;
} {
  const rawSummary = extractTextFromMcpResult(result);
  const parsed = tryParseStructuredPayload(result);
  const arr = findObjectArray(parsed, [
    'expenses',
    'transactions',
    'records',
    'entries',
    'bills',
    'items',
    'history',
    'activities',
    'data',
  ]);

  if (arr && arr.length > 0) {
    const expenses: LightsplitExpense[] = [];
    for (let idx = 0; idx < arr.length; idx += 1) {
      const item = arr[idx];
      const title = pickString(item, [
        'description',
        'title',
        'name',
        'item',
        'subject',
        'summary',
        'memo',
        'note',
      ]);
      const rawAmt =
        parseNumericAmount(item.amount) ??
        parseNumericAmount(item.total_amount) ??
        parseNumericAmount(item.totalAmount) ??
        parseNumericAmount(item.cost) ??
        parseNumericAmount(item.price) ??
        parseNumericAmount(item.value) ??
        parseNumericAmount(item.sum) ??
        (typeof item.amount_cents === 'number'
          ? item.amount_cents / 100
          : typeof item.amountCents === 'number'
            ? item.amountCents / 100
            : null);

      if (rawAmt === null && !title) continue;
      if (
        rawAmt === null &&
        !item.date &&
        !item.expense_date &&
        !item.expenseDate &&
        !item.created_at &&
        !item.createdAt
      ) {
        continue;
      }

      const rawType = pickString(item, [
        'type',
        'tx_type',
        'txType',
        'kind',
        'direction',
        'entry_type',
      ]).toLowerCase();
      let type: LightsplitExpense['type'] = 'expense';
      if (
        rawType.includes('income') ||
        rawType.includes('earn') ||
        rawType.includes('deposit') ||
        rawType.includes('credit') ||
        rawType.includes('收入')
      ) {
        type = 'income';
      } else if (
        rawType.includes('settle') ||
        rawType.includes('repay') ||
        rawType.includes('transfer') ||
        rawType.includes('結算') ||
        rawType.includes('轉帳')
      ) {
        type = 'settlement';
      }

      const amountCurrency = isPlainObject(item.amount)
        ? pickString(item.amount, ['currency', 'currency_code', 'currencyCode'])
        : '';
      const currency =
        pickString(item, ['currency', 'currency_code', 'currencyCode']) ||
        amountCurrency ||
        defaultCurrency;

      const dateRaw = pickString(item, [
        'date',
        'expense_date',
        'expenseDate',
        'transaction_date',
        'transactionDate',
        'spent_at',
        'spentAt',
        'occurred_at',
        'occurredAt',
        'paid_at',
        'paidAt',
        'created_at',
        'createdAt',
      ]);

      const category =
        pickString(item, ['category', 'category_name', 'categoryName', 'tag', 'group_category']) ||
        (type === 'income' ? '收入' : type === 'settlement' ? '結算轉帳' : '一般消費');

      const payer =
        pickString(item, ['payer', 'paid_by', 'paidBy', 'payer_name', 'payerName', 'user']) ||
        undefined;

      const note = pickString(item, ['note', 'memo', 'remark', 'comment']) || undefined;
      const id =
        pickString(item, [
          'id',
          'expense_id',
          'expenseId',
          'transaction_id',
          'transactionId',
          '_id',
        ]) || `ls-${idx}`;

      expenses.push({
        id,
        title: title || category,
        amount: Math.abs(rawAmt ?? 0),
        currency: currency.toUpperCase(),
        category,
        date: normalizeIsoDate(dateRaw) || '—',
        payer,
        note: note && note !== title ? note : undefined,
        type,
      });
    }

    return { expenses, rawSummary };
  }

  return { expenses: [], rawSummary };
}

class BrowserLightsplitClient {
  private mcpSessionId: string | null = null;
  private cachedTools: McpToolDef[] = [];
  private rpcSeq = 1;
  private debugInfo: LightsplitDebugInfo = {
    tools: [],
    ledgersTool: '',
    expensesTool: '',
    rawLedgersText: '',
    rawExpensesText: '',
  };

  public getStatus(): LightsplitStatus {
    const auth = loadAuth();
    return {
      connected: Boolean(auth.accessToken),
      userLabel: auth.userLabel,
      expiresAt: auth.expiresAt,
      selectedLedger: auth.selectedLedger,
      toolsCount: this.cachedTools.length,
    };
  }

  public getDebugInfo(): LightsplitDebugInfo {
    return { ...this.debugInfo };
  }

  public hasPendingOAuthState(state: string): boolean {
    const pending = loadPending();
    return Boolean(pending && pending.state === state);
  }

  private getCurrentRedirectUri(): string {
    return `${window.location.origin}${window.location.pathname}`;
  }

  private async ensureClientRegistered(redirectUri: string): Promise<string> {
    const existing = loadAuth();
    if (existing.clientId && existing.redirectUri === redirectUri) {
      return existing.clientId;
    }

    const res = await fetch(REGISTER_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'AetherWealth Cloud Portfolio',
        redirect_uris: [redirectUri],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Lightsplit 動態註冊失敗 (${res.status}): ${errBody.slice(0, 160)}`);
    }

    const data = (await res.json()) as { client_id: string };
    saveAuth({ clientId: data.client_id, redirectUri });
    return data.client_id;
  }

  public async startOAuth(): Promise<{ authorizeUrl: string; redirectUri: string }> {
    const redirectUri = this.getCurrentRedirectUri();
    const clientId = await this.ensureClientRegistered(redirectUri);

    const state = randomBase64Url(24);
    const codeVerifier = randomBase64Url(32);
    const codeChallenge = await sha256Base64Url(codeVerifier);

    savePending({
      state,
      codeVerifier,
      redirectUri,
      clientId,
      createdAt: Date.now(),
    });

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state,
      resource: MCP_ENDPOINT,
    });

    return {
      authorizeUrl: `${AUTHORIZE_ENDPOINT}?${params.toString()}`,
      redirectUri,
    };
  }

  public async handleCallback(code: string, state: string): Promise<void> {
    const pending = loadPending();
    if (!pending || pending.state !== state) {
      throw new Error('Lightsplit 授權狀態無效或已過期，請重新點擊登入');
    }
    savePending(null);

    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: pending.redirectUri,
      client_id: pending.clientId,
      code_verifier: pending.codeVerifier,
      resource: MCP_ENDPOINT,
    });

    const res = await fetch(TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`交換 Lightsplit Token 失敗 (${res.status}): ${txt.slice(0, 160)}`);
    }

    const tokenData = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };

    saveAuth({
      clientId: pending.clientId,
      redirectUri: pending.redirectUri,
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || '',
      expiresAt: Date.now() + (tokenData.expires_in || 3600) * 1000,
      userLabel: 'Lightsplit OAuth 已連結（唯讀）',
      selectedLedger: { id: '', name: '' },
    });

    this.mcpSessionId = null;
    this.cachedTools = [];
    await this.ensureMcpInitialized().catch(() => {});
  }

  public async setManualToken(accessToken: string, label?: string): Promise<void> {
    const clean = accessToken.trim().replace(/^Bearer\s+/i, '');
    if (!clean) throw new Error('Token 不可為空');

    saveAuth({
      accessToken: clean,
      refreshToken: '',
      expiresAt: Date.now() + 30 * 86400_000,
      userLabel: label || 'Bearer Token 已連結（唯讀）',
      selectedLedger: { id: '', name: '' },
    });

    this.mcpSessionId = null;
    this.cachedTools = [];
    await this.ensureMcpInitialized();
  }

  public selectLedger(id: string, name: string): void {
    saveAuth({ selectedLedger: { id, name: name || id } });
  }

  public async logout(): Promise<void> {
    const auth = loadAuth();
    if (auth.accessToken && auth.clientId) {
      try {
        await fetch(REVOKE_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            token: auth.accessToken,
            client_id: auth.clientId,
          }).toString(),
        });
      } catch {
        // ignore revoke network failure
      }
    }
    this.mcpSessionId = null;
    this.cachedTools = [];
    savePending(null);
    saveAuth({
      accessToken: '',
      refreshToken: '',
      expiresAt: 0,
      userLabel: '',
      selectedLedger: { id: '', name: '' },
    });
  }

  private async getValidAccessToken(): Promise<string> {
    const auth = loadAuth();
    if (!auth.accessToken) {
      throw new Error('尚未登入 Lightsplit');
    }

    if (
      auth.expiresAt > 0 &&
      Date.now() > auth.expiresAt - 60_000 &&
      auth.refreshToken &&
      auth.clientId
    ) {
      try {
        const res = await fetch(TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: auth.refreshToken,
            client_id: auth.clientId,
            resource: MCP_ENDPOINT,
          }).toString(),
        });
        if (res.ok) {
          const d = (await res.json()) as {
            access_token: string;
            refresh_token?: string;
            expires_in?: number;
          };
          saveAuth({
            accessToken: d.access_token,
            refreshToken: d.refresh_token || auth.refreshToken,
            expiresAt: Date.now() + (d.expires_in || 3600) * 1000,
          });
          return d.access_token;
        }
      } catch {
        // fallback to existing token
      }
    }

    return auth.accessToken;
  }

  private async sendMcpRpc(
    method: string,
    params?: Record<string, unknown>,
    isNotification = false,
  ): Promise<unknown> {
    const token = await this.getValidAccessToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    };
    if (this.mcpSessionId) {
      headers['Mcp-Session-Id'] = this.mcpSessionId;
    }

    const payload: Record<string, unknown> = {
      jsonrpc: '2.0',
      method,
    };
    if (!isNotification) payload.id = this.rpcSeq++;
    if (params !== undefined) payload.params = params;

    const res = await fetch(MCP_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const newSession = res.headers.get('mcp-session-id');
    if (newSession) this.mcpSessionId = newSession;

    if (res.status === 401) {
      throw new Error('Lightsplit 授權已失效，請重新登入');
    }

    if (isNotification) return null;

    const ct = res.headers.get('content-type') || '';
    const text = await res.text();

    if (!res.ok) {
      throw new Error(`Lightsplit MCP 錯誤 (${res.status}): ${text.slice(0, 180)}`);
    }

    if (ct.includes('text/event-stream')) {
      const lines = text.split('\n');
      let lastData: Record<string, unknown> | null = null;
      for (const line of lines) {
        if (line.startsWith('data:')) {
          const rawJson = line.slice(5).trim();
          if (!rawJson || rawJson === '[DONE]') continue;
          try {
            const parsed = JSON.parse(rawJson) as Record<string, unknown>;
            if (parsed.result !== undefined || parsed.error !== undefined) {
              lastData = parsed;
            }
          } catch {
            // ignore non-json SSE chunk
          }
        }
      }
      if (lastData?.error) {
        throw new Error(JSON.stringify(lastData.error));
      }
      return lastData?.result ?? null;
    }

    const json = JSON.parse(text) as { result?: unknown; error?: { message?: string } };
    if (json.error) {
      throw new Error(json.error.message || 'MCP 呼叫失敗');
    }
    return json.result ?? null;
  }

  public async ensureMcpInitialized(): Promise<McpToolDef[]> {
    if (this.cachedTools.length > 0 && this.mcpSessionId) {
      return this.cachedTools;
    }

    await this.sendMcpRpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'aetherwealth-web', version: '1.3.1' },
    });

    await this.sendMcpRpc('notifications/initialized', undefined, true);
    const toolsRes = (await this.sendMcpRpc('tools/list', {})) as { tools?: McpToolDef[] } | null;
    this.cachedTools = toolsRes?.tools || [];
    this.debugInfo.tools = this.cachedTools.map((t) => t.name);
    return this.cachedTools;
  }

  private getReadOnlyTools(): McpToolDef[] {
    return this.cachedTools.filter((t) => !WRITE_TOOL_RE.test(t.name));
  }

  private pickReadTool(
    patterns: RegExp[],
    predicate?: (t: McpToolDef) => boolean,
  ): McpToolDef | undefined {
    const readTools = this.getReadOnlyTools();
    const candidates = predicate ? readTools.filter(predicate) : readTools;
    for (const pat of patterns) {
      const found = candidates.find((t) => pat.test(t.name));
      if (found) return found;
    }
    return undefined;
  }

  private async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    const res = await this.sendMcpRpc('tools/call', { name, arguments: args });
    assertMcpNotError(res);
    return res;
  }

  private buildLedgerIdArgs(
    tool: McpToolDef,
    ledgerId: string,
    extra?: Record<string, unknown>,
  ): Record<string, unknown> {
    const props = tool.inputSchema?.properties || {};
    const propKeys = Object.keys(props);
    const idKey =
      propKeys.find((k) => /^(group_?id|ledger_?id|book_?id|account_?id)$/i.test(k)) ||
      propKeys.find((k) => k === 'id') ||
      'group_id';
    const args: Record<string, unknown> = { [idKey]: ledgerId, ...extra };
    if ('limit' in props && args.limit === undefined) {
      args.limit = 100;
    }
    return args;
  }

  public async listLedgers(): Promise<{ ledgers: LightsplitLedger[]; rawText?: string }> {
    await this.ensureMcpInitialized();

    const noRequiredId = (t: McpToolDef) =>
      !(t.inputSchema?.required || []).some((r) => /(group|ledger|book|expense|id)/i.test(r));

    const tool =
      this.pickReadTool(
        [
          /^(list|get|fetch|read)_(my_|user_|all_)?(groups|ledgers|books|accounts)/i,
          /(groups|ledgers|books).*(list|get|all)/i,
          /^(groups|ledgers|books)$/i,
          /group|ledger|book/i,
        ],
        noRequiredId,
      ) ||
      this.pickReadTool([
        /^(list|get)_(groups|ledgers|books)/i,
        /group|ledger|book/i,
      ]);

    if (!tool) {
      throw new Error(
        `找不到 Lightsplit 帳本讀取工具，目前可用工具：${this.cachedTools.map((t) => t.name).join(', ')}`,
      );
    }

    this.debugInfo.ledgersTool = tool.name;
    const res = await this.callTool(tool.name, {});
    const parsed = parseLedgersFromMcpResult(res);
    this.debugInfo.rawLedgersText = parsed.rawText;
    return parsed;
  }

  public async getLedgerExpenses(
    ledgerId: string,
    defaultCurrency = 'TWD',
  ): Promise<{
    expenses: LightsplitExpense[];
    rawSummary: string;
  }> {
    await this.ensureMcpInitialized();

    const tool = this.pickReadTool([
      /^(list|get|fetch|read|search|query)_(group_|ledger_)?(expenses|transactions|records|bills|entries|items|activities|history)/i,
      /(expense|transaction|record|bill|entry)s?.*(list|get|read|history)/i,
      /^(get|read|view|fetch)_(group|ledger|book)(_detail|_info|_summary)?$/i,
      /expense|transaction|bill|record/i,
    ]);

    if (!tool) {
      throw new Error(
        `找不到 Lightsplit 唯讀明細工具，目前可用工具：${this.cachedTools.map((t) => t.name).join(', ')}`,
      );
    }

    this.debugInfo.expensesTool = tool.name;
    const args = this.buildLedgerIdArgs(tool, ledgerId);
    const res = await this.callTool(tool.name, args);
    const parsed = parseExpensesFromMcpResult(res, defaultCurrency);
    this.debugInfo.rawExpensesText = parsed.rawSummary;
    return parsed;
  }
}

export const lightsplitClient = new BrowserLightsplitClient();
