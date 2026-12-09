import crypto from 'node:crypto';
import { repository } from '../db/repository.js';

const LIGHTSPLIT_BASE = 'https://api.lightsplit.com';
const MCP_ENDPOINT = `${LIGHTSPLIT_BASE}/mcp`;
const REGISTER_ENDPOINT = `${LIGHTSPLIT_BASE}/oauth/register`;
const AUTHORIZE_ENDPOINT = `${LIGHTSPLIT_BASE}/oauth/authorize`;
const TOKEN_ENDPOINT = `${LIGHTSPLIT_BASE}/oauth/token`;
const REVOKE_ENDPOINT = `${LIGHTSPLIT_BASE}/oauth/revoke`;

interface PendingOAuthState {
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  frontendOrigin: string;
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

export interface LightsplitLedger {
  id: string;
  name: string;
  currency: string;
  memberCount?: number;
  description?: string;
  raw?: unknown;
}

export interface LightsplitExpense {
  id: string;
  title: string;
  amount: number;
  currency: string;
  category: string;
  date: string;
  payer?: string;
  note?: string;
  type: 'expense' | 'income' | 'settlement';
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function sha256Base64Url(input: string): string {
  return base64Url(crypto.createHash('sha256').update(input).digest());
}

function extractTextFromMcpResult(result: unknown): string {
  if (!result || typeof result !== 'object') return String(result ?? '');
  const r = result as { content?: Array<{ type?: string; text?: string }>; structuredContent?: unknown };
  if (Array.isArray(r.content)) {
    return r.content
      .filter((c) => typeof c?.text === 'string')
      .map((c) => c.text)
      .join('\n');
  }
  return JSON.stringify(result, null, 2);
}

function tryParseJsonPayload(result: unknown): unknown {
  if (result && typeof result === 'object') {
    const r = result as { structuredContent?: unknown; content?: Array<{ type?: string; text?: string }> };
    if (r.structuredContent !== undefined) return r.structuredContent;
    if (Array.isArray(r.content)) {
      for (const item of r.content) {
        if (typeof item?.text === 'string') {
          const trimmed = item.text.trim();
          if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            try {
              return JSON.parse(trimmed);
            } catch {
              // continue
            }
          }
          // Try extracting JSON codeblock
          const match = trimmed.match(/```json\s*([\s\S]*?)```/i) || trimmed.match(/(\[[\s\S]*\]|\{[\s\S]*\})/);
          if (match) {
            try {
              return JSON.parse(match[1]);
            } catch {
              // ignore
            }
          }
        }
      }
    }
  }
  return null;
}

export class LightsplitService {
  private pendingStates = new Map<string, PendingOAuthState>();
  private mcpSessionId: string | null = null;
  private cachedTools: McpToolDef[] = [];
  private rpcSeq = 1;

  private cleanupPendingStates() {
    const cutoff = Date.now() - 10 * 60_000;
    for (const [k, v] of this.pendingStates.entries()) {
      if (v.createdAt < cutoff) this.pendingStates.delete(k);
    }
  }

  private async ensureClientRegistered(redirectUri: string): Promise<string> {
    const existing = repository.getLightsplitAuth();
    if (existing?.client_id && existing.redirect_uri === redirectUri) {
      return existing.client_id;
    }

    const res = await fetch(REGISTER_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'AetherWealth Portfolio App',
        redirect_uris: [redirectUri],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Lightsplit 動態註冊失敗 (${res.status}): ${errBody.slice(0, 200)}`);
    }

    const data = (await res.json()) as { client_id: string };
    repository.saveLightsplitAuth({ client_id: data.client_id, redirect_uri: redirectUri });
    return data.client_id;
  }

  public async startAuth(origin: string): Promise<{ authorizeUrl: string; redirectUri: string }> {
    this.cleanupPendingStates();
    const cleanOrigin = origin.replace(/\/$/, '');
    const redirectUri = `${cleanOrigin}/api/lightsplit/oauth/callback`;
    const clientId = await this.ensureClientRegistered(redirectUri);

    const state = base64Url(crypto.randomBytes(24));
    const codeVerifier = base64Url(crypto.randomBytes(32));
    const codeChallenge = sha256Base64Url(codeVerifier);

    this.pendingStates.set(state, {
      codeVerifier,
      redirectUri,
      clientId,
      frontendOrigin: cleanOrigin,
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

  public async handleCallback(code: string, state: string): Promise<{ frontendOrigin: string }> {
    const pending = this.pendingStates.get(state);
    if (!pending) {
      throw new Error('OAuth state 無效或已過期，請重新登入');
    }
    this.pendingStates.delete(state);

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
      const txt = await res.text();
      throw new Error(`交換 Token 失敗 (${res.status}): ${txt.slice(0, 200)}`);
    }

    const tokenData = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };

    const expiresAt = Date.now() + (tokenData.expires_in || 3600) * 1000;
    repository.saveLightsplitAuth({
      client_id: pending.clientId,
      redirect_uri: pending.redirectUri,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || '',
      expires_at: expiresAt,
      user_label: 'Lightsplit OAuth 已連結',
    });

    this.mcpSessionId = null;
    this.cachedTools = [];
    // Pre-discover MCP tools
    await this.ensureMcpInitialized().catch(() => {});

    return { frontendOrigin: pending.frontendOrigin };
  }

  public async setManualToken(accessToken: string, label?: string): Promise<void> {
    const clean = accessToken.trim().replace(/^Bearer\s+/i, '');
    if (!clean) throw new Error('Token 不可為空');

    repository.saveLightsplitAuth({
      access_token: clean,
      refresh_token: '',
      expires_at: Date.now() + 30 * 86400_000,
      user_label: label || 'Bearer Token 已連結',
    });

    this.mcpSessionId = null;
    this.cachedTools = [];
    await this.ensureMcpInitialized();
  }

  public async logout(): Promise<void> {
    const auth = repository.getLightsplitAuth();
    if (auth?.access_token && auth?.client_id) {
      try {
        await fetch(REVOKE_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            token: auth.access_token,
            client_id: auth.client_id,
          }).toString(),
        });
      } catch {
        // ignore revoke network failure
      }
    }
    this.mcpSessionId = null;
    this.cachedTools = [];
    repository.clearLightsplitAuth();
  }

  private async getValidAccessToken(): Promise<string> {
    const auth = repository.getLightsplitAuth();
    if (!auth?.access_token) {
      throw new Error('尚未登入 Lightsplit');
    }

    if (auth.expires_at > 0 && Date.now() > auth.expires_at - 60_000 && auth.refresh_token && auth.client_id) {
      try {
        const res = await fetch(TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: auth.refresh_token,
            client_id: auth.client_id,
            resource: MCP_ENDPOINT,
          }).toString(),
        });
        if (res.ok) {
          const d = (await res.json()) as { access_token: string; refresh_token?: string; expires_in?: number };
          repository.saveLightsplitAuth({
            access_token: d.access_token,
            refresh_token: d.refresh_token || auth.refresh_token,
            expires_at: Date.now() + (d.expires_in || 3600) * 1000,
          });
          return d.access_token;
        }
      } catch {
        // fallback to existing token
      }
    }

    return auth.access_token;
  }

  private async sendMcpRpc(method: string, params?: Record<string, unknown>, isNotification = false): Promise<unknown> {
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
    if (!isNotification) {
      payload.id = this.rpcSeq++;
    }
    if (params !== undefined) {
      payload.params = params;
    }

    const res = await fetch(MCP_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const newSession = res.headers.get('mcp-session-id');
    if (newSession) {
      this.mcpSessionId = newSession;
    }

    if (res.status === 401) {
      throw new Error('Lightsplit 授權已失效，請重新登入');
    }

    if (isNotification) return null;

    const ct = res.headers.get('content-type') || '';
    const text = await res.text();

    if (!res.ok) {
      throw new Error(`Lightsplit MCP 錯誤 (${res.status}): ${text.slice(0, 200)}`);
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
      clientInfo: { name: 'aetherwealth', version: '1.0.0' },
    });

    await this.sendMcpRpc('notifications/initialized', undefined, true);
    const toolsRes = (await this.sendMcpRpc('tools/list', {})) as { tools?: McpToolDef[] } | null;
    this.cachedTools = toolsRes?.tools || [];
    return this.cachedTools;
  }

  public getStatus() {
    const auth = repository.getLightsplitAuth();
    const selectedLedger = repository.getSelectedLightsplitLedger();
    return {
      connected: Boolean(auth?.access_token),
      userLabel: auth?.user_label || '',
      expiresAt: auth?.expires_at || 0,
      selectedLedger,
      toolsCount: this.cachedTools.length,
    };
  }

  public async getToolsDebug(): Promise<McpToolDef[]> {
    return this.ensureMcpInitialized();
  }

  private pickTool(patterns: RegExp[]): McpToolDef | undefined {
    for (const pat of patterns) {
      const found = this.cachedTools.find((t) => pat.test(t.name));
      if (found) return found;
    }
    return undefined;
  }

  private async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    return this.sendMcpRpc('tools/call', { name, arguments: args });
  }

  public async listLedgers(): Promise<{ ledgers: LightsplitLedger[]; rawText?: string }> {
    await this.ensureMcpInitialized();
    const tool = this.pickTool([
      /^(list|get)_(groups|ledgers|books)/i,
      /(group|ledger|book)s?.*(list|get|all)/i,
      /group|ledger|book/i,
    ]);

    if (!tool) {
      throw new Error(`找不到 Lightsplit 帳本列表工具，目前可用工具：${this.cachedTools.map((t) => t.name).join(', ')}`);
    }

    const res = await this.callTool(tool.name, {});
    const parsed = tryParseJsonPayload(res);
    const rawText = extractTextFromMcpResult(res);

    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object'
        ? ((parsed as Record<string, unknown>).groups ||
            (parsed as Record<string, unknown>).ledgers ||
            (parsed as Record<string, unknown>).items ||
            (parsed as Record<string, unknown>).data)
        : null;

    if (Array.isArray(arr)) {
      const ledgers: LightsplitLedger[] = arr.map((g: Record<string, unknown>, idx) => ({
        id: String(g.id ?? g.group_id ?? g.ledger_id ?? g._id ?? idx),
        name: String(g.name ?? g.title ?? g.group_name ?? `帳本 #${idx + 1}`),
        currency: String(g.currency ?? g.default_currency ?? 'TWD'),
        memberCount: typeof g.member_count === 'number' ? g.member_count : Array.isArray(g.members) ? g.members.length : undefined,
        description: typeof g.description === 'string' ? g.description : undefined,
        raw: g,
      }));
      return { ledgers, rawText };
    }

    return { ledgers: [], rawText };
  }

  private buildLedgerIdArgs(tool: McpToolDef, ledgerId: string, extra?: Record<string, unknown>): Record<string, unknown> {
    const props = Object.keys(tool.inputSchema?.properties || {});
    const idKey =
      props.find((k) => /^(group_?id|ledger_?id|book_?id)$/i.test(k)) ||
      props.find((k) => k === 'id') ||
      'group_id';
    return { [idKey]: ledgerId, ...extra };
  }

  public async getLedgerExpenses(ledgerId: string): Promise<{
    expenses: LightsplitExpense[];
    rawSummary: string;
  }> {
    await this.ensureMcpInitialized();
    const tool = this.pickTool([
      /^(list|get)_(expenses|transactions|records|items)/i,
      /(expense|transaction|record).*list|get/i,
      /get_group$|group_detail/i,
      /expense|transaction/i,
    ]);

    if (!tool) {
      throw new Error('找不到 Lightsplit 查詢明細工具');
    }

    const args = this.buildLedgerIdArgs(tool, ledgerId);
    const res = await this.callTool(tool.name, args);
    const rawSummary = extractTextFromMcpResult(res);
    const parsed = tryParseJsonPayload(res);

    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object'
        ? ((parsed as Record<string, unknown>).expenses ||
            (parsed as Record<string, unknown>).transactions ||
            (parsed as Record<string, unknown>).records ||
            (parsed as Record<string, unknown>).items)
        : null;

    if (Array.isArray(arr)) {
      const expenses: LightsplitExpense[] = arr.map((item: Record<string, unknown>, idx) => {
        const rawAmt = Number(item.amount ?? item.total_amount ?? item.price ?? 0);
        const rawType = String(item.type ?? item.tx_type ?? 'expense').toLowerCase();
        const type: LightsplitExpense['type'] =
          rawType.includes('income') ? 'income' : rawType.includes('settle') || rawType.includes('transfer') ? 'settlement' : 'expense';
        return {
          id: String(item.id ?? item.expense_id ?? idx),
          title: String(item.description ?? item.title ?? item.name ?? item.note ?? '消費紀錄'),
          amount: Math.abs(rawAmt),
          currency: String(item.currency ?? 'TWD'),
          category: String(item.category ?? item.category_name ?? '一般消費'),
          date: String(item.date ?? item.expense_date ?? item.created_at ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10),
          payer: typeof item.payer === 'string' ? item.payer : typeof item.paid_by === 'string' ? item.paid_by : undefined,
          note: typeof item.note === 'string' ? item.note : undefined,
          type,
        };
      });
      return { expenses, rawSummary };
    }

    return { expenses: [], rawSummary };
  }

  public async addLedgerExpense(
    ledgerId: string,
    input: {
      title: string;
      amount: number;
      currency: string;
      category?: string;
      date?: string;
      note?: string;
    },
  ): Promise<{ resultText: string }> {
    await this.ensureMcpInitialized();
    const tool = this.pickTool([
      /^(add|create|log|record)_(expense|transaction)/i,
      /(add|create|new).*expense/i,
    ]);

    if (!tool) {
      throw new Error('Lightsplit MCP 未提供新增支出工具');
    }

    const props = Object.keys(tool.inputSchema?.properties || {});
    const args = this.buildLedgerIdArgs(tool, ledgerId);

    const setIfProp = (candidates: string[], val: unknown, fallbackKey?: string) => {
      const match = props.find((p) => candidates.includes(p.toLowerCase()));
      if (match) args[match] = val;
      else if (fallbackKey) args[fallbackKey] = val;
    };

    setIfProp(['description', 'title', 'name', 'item'], input.title, 'description');
    setIfProp(['amount', 'total_amount', 'price', 'cost'], input.amount, 'amount');
    setIfProp(['currency', 'currency_code'], input.currency, 'currency');
    if (input.category) setIfProp(['category', 'category_name'], input.category);
    if (input.date) setIfProp(['date', 'expense_date'], input.date);
    if (input.note) setIfProp(['note', 'memo'], input.note);

    const res = await this.callTool(tool.name, args);
    return { resultText: extractTextFromMcpResult(res) };
  }
}

export const lightsplitService = new LightsplitService();
