import crypto from 'node:crypto';
import type { CurrencyCode, LiveQuote } from '../providers/types.js';
import type { SyncCategory, SyncHolding, SyncQuoteEntry, SyncSettingEntry, SyncSnapshot, SyncTransaction } from '../sync/mergeEngine.js';
import { db, ensureDefaultCategoriesAndSettings, seedDemoData } from './database.js';

export interface AssetCategory {
  id: string;
  name: string;
  quote_provider: 'twse' | 'yahoo' | 'binance' | 'manual';
  default_currency: CurrencyCode;
  color: string;
  is_enabled: number;
  sort_order: number;
}

export interface Holding {
  id: number;
  symbol: string;
  display_name: string;
  category_id: string;
  market: string;
  quote_currency: CurrencyCode;
  quantity: number;
  avg_cost: number;
  manual_price: number | null;
  logo_url: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface LightsplitAuthRecord {
  id: number;
  client_id: string;
  redirect_uri: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user_label: string;
  updated_at: string;
}

export type TxType = 'buy' | 'sell' | 'dividend' | 'expense' | 'income' | 'transfer';

export interface Transaction {
  id: number;
  holding_id: number | null;
  tx_type: TxType;
  symbol: string | null;
  category_id: string | null;
  quantity: number;
  unit_price: number;
  fee: number;
  total_amount: number;
  currency: CurrencyCode;
  expense_category: string | null;
  note: string;
  tx_date: string;
  created_at: string;
}

export interface AppSettings {
  display_currency: 'TWD' | 'USD';
  color_scheme: 'us' | 'tw';
  refresh_interval_ms: number;
  theme: 'black' | 'light';
}

export function normalizeSymbol(symbol: string, categoryId: string): string {
  const clean = symbol.trim().toUpperCase();
  if (categoryId === 'crypto') {
    if (!clean.endsWith('USDT') && !clean.endsWith('BUSD') && !clean.endsWith('USDC') && !clean.endsWith('BTC')) {
      return `${clean}USDT`;
    }
  }
  if (categoryId === 'tw_stock') {
    return clean.replace(/\.TWO?$/i, '');
  }
  return clean;
}

export const repository = {
  // Categories
  listCategories(): AssetCategory[] {
    return db
      .prepare(`SELECT * FROM asset_categories WHERE is_enabled = 1 AND deleted_at_ms = 0 ORDER BY sort_order ASC, id ASC`)
      .all() as unknown as AssetCategory[];
  },

  createCategory(input: {
    id: string;
    name: string;
    quote_provider: 'twse' | 'yahoo' | 'binance' | 'manual';
    default_currency: CurrencyCode;
    color: string;
  }): AssetCategory {
    const cleanId = input.id.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const maxOrder = db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as m FROM asset_categories`).get() as { m: number };
    const nowMs = Date.now();
    db.prepare(`
      INSERT INTO asset_categories (id, name, quote_provider, default_currency, color, is_enabled, sort_order, sync_id, updated_at_ms, deleted_at_ms)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, 0)
    `).run(cleanId, input.name.trim(), input.quote_provider, input.default_currency, input.color, maxOrder.m + 1, `cat:${cleanId}`, nowMs);
    return db.prepare(`SELECT * FROM asset_categories WHERE id = ?`).get(cleanId) as unknown as AssetCategory;
  },

  // Holdings
  listHoldings(): Holding[] {
    return db.prepare(`SELECT * FROM holdings WHERE deleted_at_ms = 0 ORDER BY category_id ASC, id ASC`).all() as unknown as Holding[];
  },

  getHolding(id: number): Holding | undefined {
    return db.prepare(`SELECT * FROM holdings WHERE id = ? AND deleted_at_ms = 0`).get(id) as unknown as Holding | undefined;
  },

  createHolding(input: {
    symbol: string;
    display_name: string;
    category_id: string;
    market?: string;
    quote_currency?: CurrencyCode;
    quantity: number;
    avg_cost: number;
    manual_price?: number | null;
    logo_url?: string;
    notes?: string;
    record_initial_tx?: boolean;
  }): Holding {
    const now = new Date().toISOString();
    const nowMs = Date.now();
    const category = db.prepare(`SELECT * FROM asset_categories WHERE id = ?`).get(input.category_id) as
      | AssetCategory
      | undefined;
    const normSymbol = normalizeSymbol(input.symbol, input.category_id);
    const currency = input.quote_currency || category?.default_currency || 'USD';

    const existing = db
      .prepare(`SELECT * FROM holdings WHERE symbol = ? AND category_id = ? AND deleted_at_ms = 0`)
      .get(normSymbol, input.category_id) as unknown as Holding | undefined;

    if (existing) {
      // Weighted average merge if same symbol & category already held
      const newQty = existing.quantity + input.quantity;
      const newAvgCost =
        newQty > 0
          ? (existing.quantity * existing.avg_cost + input.quantity * input.avg_cost) / newQty
          : input.avg_cost;
      db.prepare(`
        UPDATE holdings
        SET quantity = ?, avg_cost = ?, display_name = ?, logo_url = ?, updated_at = ?, updated_at_ms = ?
        WHERE id = ?
      `).run(
        newQty,
        newAvgCost,
        input.display_name || existing.display_name,
        input.logo_url || existing.logo_url || '',
        now,
        nowMs,
        existing.id,
      );

      if (input.record_initial_tx !== false) {
        db.prepare(`
          INSERT INTO transactions (holding_id, tx_type, symbol, category_id, quantity, unit_price, fee, total_amount, currency, note, tx_date, created_at, sync_id, updated_at_ms, deleted_at_ms)
          VALUES (?, 'buy', ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0)
        `).run(
          existing.id,
          normSymbol,
          input.category_id,
          input.quantity,
          input.avg_cost,
          input.quantity * input.avg_cost,
          currency,
          input.notes || '加碼買入',
          now.slice(0, 10),
          now,
          crypto.randomUUID(),
          nowMs,
        );
      }
      return this.getHolding(existing.id)!;
    }

    const res = db
      .prepare(`
        INSERT INTO holdings (symbol, display_name, category_id, market, quote_currency, quantity, avg_cost, manual_price, logo_url, notes, created_at, updated_at, sync_id, updated_at_ms, deleted_at_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `)
      .run(
        normSymbol,
        input.display_name.trim() || normSymbol,
        input.category_id,
        input.market || '',
        currency,
        input.quantity,
        input.avg_cost,
        input.manual_price ?? null,
        input.logo_url || '',
        input.notes || '',
        now,
        now,
        crypto.randomUUID(),
        nowMs,
      );

    const newId = Number(res.lastInsertRowid);

    if (input.record_initial_tx !== false && input.category_id !== 'cash') {
      db.prepare(`
        INSERT INTO transactions (holding_id, tx_type, symbol, category_id, quantity, unit_price, fee, total_amount, currency, note, tx_date, created_at, sync_id, updated_at_ms, deleted_at_ms)
        VALUES (?, 'buy', ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        newId,
        normSymbol,
        input.category_id,
        input.quantity,
        input.avg_cost,
        input.quantity * input.avg_cost,
        currency,
        input.notes || '初始建倉',
        now.slice(0, 10),
        now,
        crypto.randomUUID(),
        nowMs,
      );
    }

    return this.getHolding(newId)!;
  },

  updateHolding(
    id: number,
    patch: Partial<{
      display_name: string;
      market: string;
      quantity: number;
      avg_cost: number;
      manual_price: number | null;
      logo_url: string;
      notes: string;
      quote_currency: CurrencyCode;
    }>,
  ): Holding | undefined {
    const existing = this.getHolding(id);
    if (!existing) return undefined;
    const now = new Date().toISOString();
    const nowMs = Date.now();

    db.prepare(`
      UPDATE holdings
      SET display_name = ?, market = ?, quantity = ?, avg_cost = ?, manual_price = ?, logo_url = ?, notes = ?, quote_currency = ?, updated_at = ?, updated_at_ms = ?
      WHERE id = ?
    `).run(
      patch.display_name ?? existing.display_name,
      patch.market ?? existing.market,
      patch.quantity ?? existing.quantity,
      patch.avg_cost ?? existing.avg_cost,
      patch.manual_price !== undefined ? patch.manual_price : existing.manual_price,
      patch.logo_url !== undefined ? patch.logo_url : existing.logo_url,
      patch.notes ?? existing.notes,
      patch.quote_currency ?? existing.quote_currency,
      now,
      nowMs,
      id,
    );

    return this.getHolding(id);
  },

  deleteHolding(id: number): boolean {
    const nowMs = Date.now();
    const info = db.prepare(`UPDATE holdings SET deleted_at_ms = ?, updated_at_ms = ? WHERE id = ? AND deleted_at_ms = 0`).run(nowMs, nowMs, id);
    return Number(info.changes) > 0;
  },

  // Transactions
  listTransactions(filter?: { type?: string; holding_id?: number; limit?: number }): Transaction[] {
    const clauses: string[] = [`deleted_at_ms = 0`];
    const params: Array<string | number> = [];

    if (filter?.type === 'investment') {
      clauses.push(`tx_type IN ('buy', 'sell', 'dividend')`);
    } else if (filter?.type === 'cashflow') {
      clauses.push(`tx_type IN ('expense', 'income', 'transfer')`);
    } else if (filter?.type) {
      clauses.push(`tx_type = ?`);
      params.push(filter.type);
    }

    if (filter?.holding_id) {
      clauses.push(`holding_id = ?`);
      params.push(filter.holding_id);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = filter?.limit ? `LIMIT ${Number(filter.limit)}` : 'LIMIT 300';

    return db
      .prepare(`SELECT * FROM transactions ${where} ORDER BY tx_date DESC, id DESC ${limit}`)
      .all(...params) as unknown as Transaction[];
  },

  createTransaction(input: {
    holding_id?: number | null;
    tx_type: TxType;
    symbol?: string | null;
    category_id?: string | null;
    quantity?: number;
    unit_price?: number;
    fee?: number;
    total_amount?: number;
    currency: CurrencyCode;
    expense_category?: string | null;
    note?: string;
    tx_date?: string;
  }): Transaction {
    const now = new Date().toISOString();
    const nowMs = Date.now();
    const qty = Number(input.quantity || 0);
    const price = Number(input.unit_price || 0);
    const fee = Number(input.fee || 0);
    const total =
      input.total_amount !== undefined && input.total_amount !== null
        ? Number(input.total_amount)
        : qty * price + (input.tx_type === 'buy' ? fee : -fee);

    let holdingId = input.holding_id ?? null;
    let symbol = input.symbol ?? null;
    let categoryId = input.category_id ?? null;

    if (holdingId) {
      const h = this.getHolding(holdingId);
      if (h) {
        symbol = symbol || h.symbol;
        categoryId = categoryId || h.category_id;

        if (input.tx_type === 'buy' && qty > 0) {
          const newQty = h.quantity + qty;
          const totalCost = h.quantity * h.avg_cost + qty * price + fee;
          const newAvg = newQty > 0 ? totalCost / newQty : h.avg_cost;
          this.updateHolding(h.id, { quantity: newQty, avg_cost: newAvg });
        } else if (input.tx_type === 'sell' && qty > 0) {
          const newQty = Math.max(0, h.quantity - qty);
          this.updateHolding(h.id, { quantity: newQty });
        }
      }
    }

    const res = db
      .prepare(`
        INSERT INTO transactions (holding_id, tx_type, symbol, category_id, quantity, unit_price, fee, total_amount, currency, expense_category, note, tx_date, created_at, sync_id, updated_at_ms, deleted_at_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `)
      .run(
        holdingId,
        input.tx_type,
        symbol,
        categoryId,
        qty,
        price,
        fee,
        total,
        input.currency,
        input.expense_category ?? null,
        input.note || '',
        input.tx_date || now.slice(0, 10),
        now,
        crypto.randomUUID(),
        nowMs,
      );

    return db
      .prepare(`SELECT * FROM transactions WHERE id = ?`)
      .get(Number(res.lastInsertRowid)) as unknown as Transaction;
  },

  deleteTransaction(id: number): boolean {
    const nowMs = Date.now();
    const info = db.prepare(`UPDATE transactions SET deleted_at_ms = ?, updated_at_ms = ? WHERE id = ? AND deleted_at_ms = 0`).run(nowMs, nowMs, id);
    return Number(info.changes) > 0;
  },

  // Settings
  getSettings(): AppSettings {
    const rows = db.prepare(`SELECT key, value FROM settings`).all() as Array<{ key: string; value: string }>;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      display_currency: (map.get('display_currency') === 'USD' ? 'USD' : 'TWD'),
      color_scheme: (map.get('color_scheme') === 'tw' ? 'tw' : 'us'),
      refresh_interval_ms: Math.max(200, Number(map.get('refresh_interval_ms') || 200)),
      theme: (map.get('theme') === 'light' ? 'light' : 'black'),
    };
  },

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const upsert = db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`);
    const upsertMeta = db.prepare(`INSERT OR REPLACE INTO settings_meta (key, updated_at_ms) VALUES (?, ?)`);
    const nowMs = Date.now();
    if (patch.display_currency) {
      upsert.run('display_currency', patch.display_currency);
      upsertMeta.run('display_currency', nowMs);
    }
    if (patch.color_scheme) {
      upsert.run('color_scheme', patch.color_scheme);
      upsertMeta.run('color_scheme', nowMs);
    }
    if (patch.theme === 'black' || patch.theme === 'light') {
      upsert.run('theme', patch.theme);
      upsertMeta.run('theme', nowMs);
    }
    if (patch.refresh_interval_ms !== undefined) {
      const clamped = Math.min(5000, Math.max(200, Number(patch.refresh_interval_ms)));
      upsert.run('refresh_interval_ms', String(clamped));
      upsertMeta.run('refresh_interval_ms', nowMs);
    }
    return this.getSettings();
  },

  // Lightsplit Auth & Selected Ledger
  getLightsplitAuth(): LightsplitAuthRecord | undefined {
    return db.prepare(`SELECT * FROM lightsplit_auth WHERE id = 1`).get() as unknown as LightsplitAuthRecord | undefined;
  },

  saveLightsplitAuth(input: Partial<Omit<LightsplitAuthRecord, 'id' | 'updated_at'>>): LightsplitAuthRecord {
    const existing = this.getLightsplitAuth();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO lightsplit_auth (id, client_id, redirect_uri, access_token, refresh_token, expires_at, user_label, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        client_id = excluded.client_id,
        redirect_uri = excluded.redirect_uri,
        access_token = excluded.access_token,
        refresh_token = excluded.refresh_token,
        expires_at = excluded.expires_at,
        user_label = excluded.user_label,
        updated_at = excluded.updated_at
    `).run(
      input.client_id ?? existing?.client_id ?? '',
      input.redirect_uri ?? existing?.redirect_uri ?? '',
      input.access_token ?? existing?.access_token ?? '',
      input.refresh_token ?? existing?.refresh_token ?? '',
      input.expires_at ?? existing?.expires_at ?? 0,
      input.user_label ?? existing?.user_label ?? '',
      now,
    );
    return this.getLightsplitAuth()!;
  },

  clearLightsplitAuth(): void {
    db.prepare(`DELETE FROM lightsplit_auth WHERE id = 1`).run();
    this.setSelectedLightsplitLedger('', '');
  },

  getSelectedLightsplitLedger(): { id: string; name: string } {
    const rows = db
      .prepare(`SELECT key, value FROM settings WHERE key IN ('lightsplit_selected_ledger_id', 'lightsplit_selected_ledger_name')`)
      .all() as Array<{ key: string; value: string }>;
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      id: map.get('lightsplit_selected_ledger_id') || '',
      name: map.get('lightsplit_selected_ledger_name') || '',
    };
  },

  setSelectedLightsplitLedger(id: string, name: string): void {
    const upsert = db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`);
    upsert.run('lightsplit_selected_ledger_id', id);
    upsert.run('lightsplit_selected_ledger_name', name);
  },

  exportAll() {
    return {
      exportedAt: new Date().toISOString(),
      categories: this.listCategories(),
      holdings: this.listHoldings(),
      transactions: this.listTransactions({ limit: 1000 }),
      settings: this.getSettings(),
    };
  },

  resetDemo() {
    seedDemoData(true);
  },

  clearAll() {
    ensureDefaultCategoriesAndSettings();
    const nowMs = Date.now();
    db.prepare(`UPDATE transactions SET deleted_at_ms = ?, updated_at_ms = ? WHERE deleted_at_ms = 0`).run(nowMs, nowMs);
    db.prepare(`UPDATE holdings SET deleted_at_ms = ?, updated_at_ms = ? WHERE deleted_at_ms = 0`).run(nowMs, nowMs);
    db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('seeded', '1')`).run();
  },

  exportSyncSnapshot(liveQuotes: Record<string, LiveQuote>, fxRate: number): SyncSnapshot {
    const deviceRow = db.prepare(`SELECT value FROM settings WHERE key = 'device_id'`).get() as { value: string } | undefined;
    const deviceId = deviceRow?.value || crypto.randomUUID();

    const categories = db.prepare(`SELECT * FROM asset_categories`).all() as unknown as SyncCategory[];
    const holdingsRaw = db.prepare(`SELECT * FROM holdings`).all() as unknown as Array<
      Holding & { sync_id: string; updated_at_ms: number; deleted_at_ms: number }
    >;
    const idToSyncId = new Map(holdingsRaw.map((h) => [h.id, h.sync_id]));

    const holdings: SyncHolding[] = holdingsRaw.map((h) => ({
      sync_id: h.sync_id,
      symbol: h.symbol,
      display_name: h.display_name,
      category_id: h.category_id,
      market: h.market,
      quote_currency: h.quote_currency,
      quantity: h.quantity,
      avg_cost: h.avg_cost,
      manual_price: h.manual_price,
      logo_url: h.logo_url,
      notes: h.notes,
      created_at: h.created_at,
      updated_at: h.updated_at,
      updated_at_ms: h.updated_at_ms,
      deleted_at_ms: h.deleted_at_ms,
    }));

    const txRaw = db.prepare(`SELECT * FROM transactions`).all() as unknown as Array<
      Transaction & { sync_id: string; updated_at_ms: number; deleted_at_ms: number }
    >;
    const transactions: SyncTransaction[] = txRaw.map((t) => ({
      sync_id: t.sync_id,
      holding_sync_id: t.holding_id ? idToSyncId.get(t.holding_id) ?? null : null,
      tx_type: t.tx_type,
      symbol: t.symbol,
      category_id: t.category_id,
      quantity: t.quantity,
      unit_price: t.unit_price,
      fee: t.fee,
      total_amount: t.total_amount,
      currency: t.currency,
      expense_category: t.expense_category,
      note: t.note,
      tx_date: t.tx_date,
      created_at: t.created_at,
      updated_at_ms: t.updated_at_ms,
      deleted_at_ms: t.deleted_at_ms,
    }));

    const syncSettingKeys = ['display_currency', 'color_scheme', 'refresh_interval_ms', 'theme'];
    const settingsRows = db.prepare(`SELECT key, value FROM settings`).all() as Array<{ key: string; value: string }>;
    const metaRows = db.prepare(`SELECT key, updated_at_ms FROM settings_meta`).all() as Array<{ key: string; updated_at_ms: number }>;
    const valMap = new Map(settingsRows.map((r) => [r.key, r.value]));
    const metaMap = new Map(metaRows.map((r) => [r.key, r.updated_at_ms]));

    const settingsObj: Record<string, SyncSettingEntry> = {};
    for (const k of syncSettingKeys) {
      if (valMap.has(k)) {
        settingsObj[k] = {
          value: valMap.get(k)!,
          updated_at_ms: metaMap.get(k) || 1,
        };
      }
    }

    const quoteCache: Record<string, SyncQuoteEntry> = {};
    for (const [k, q] of Object.entries(liveQuotes)) {
      quoteCache[k] = {
        key: q.key,
        symbol: q.symbol,
        categoryId: q.categoryId,
        name: q.name,
        price: q.price,
        prevClose: q.prevClose,
        change: q.change,
        changePercent: q.changePercent,
        currency: q.currency,
        provider: q.provider,
        updatedAt: q.updatedAt,
      };
    }

    return {
      schemaVersion: 1,
      deviceId,
      syncedAt: Date.now(),
      fxRate,
      categories,
      holdings,
      transactions,
      settings: settingsObj,
      quoteCache,
    };
  },

  applyMergedSnapshot(merged: SyncSnapshot): void {
    db.exec('BEGIN IMMEDIATE');
    try {
      const upsertCat = db.prepare(`
        INSERT INTO asset_categories (id, name, quote_provider, default_currency, color, is_enabled, sort_order, sync_id, updated_at_ms, deleted_at_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          quote_provider = excluded.quote_provider,
          default_currency = excluded.default_currency,
          color = excluded.color,
          is_enabled = excluded.is_enabled,
          sort_order = excluded.sort_order,
          sync_id = excluded.sync_id,
          updated_at_ms = excluded.updated_at_ms,
          deleted_at_ms = excluded.deleted_at_ms
      `);
      for (const c of merged.categories) {
        upsertCat.run(
          c.id,
          c.name,
          c.quote_provider,
          c.default_currency,
          c.color,
          c.is_enabled ?? 1,
          c.sort_order ?? 10,
          c.sync_id || `cat:${c.id}`,
          c.updated_at_ms || Date.now(),
          c.deleted_at_ms || 0,
        );
      }

      db.exec(`DELETE FROM transactions; DELETE FROM holdings;`);

      const insertHold = db.prepare(`
        INSERT INTO holdings (symbol, display_name, category_id, market, quote_currency, quantity, avg_cost, manual_price, logo_url, notes, created_at, updated_at, sync_id, updated_at_ms, deleted_at_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const syncIdToNewId = new Map<string, number>();
      for (const h of merged.holdings) {
        const res = insertHold.run(
          h.symbol,
          h.display_name,
          h.category_id,
          h.market || '',
          h.quote_currency,
          h.quantity,
          h.avg_cost,
          h.manual_price ?? null,
          h.logo_url || '',
          h.notes || '',
          h.created_at || new Date().toISOString(),
          h.updated_at || new Date().toISOString(),
          h.sync_id,
          h.updated_at_ms || Date.now(),
          h.deleted_at_ms || 0,
        );
        syncIdToNewId.set(h.sync_id, Number(res.lastInsertRowid));
      }

      const insertTx = db.prepare(`
        INSERT INTO transactions (holding_id, tx_type, symbol, category_id, quantity, unit_price, fee, total_amount, currency, expense_category, note, tx_date, created_at, sync_id, updated_at_ms, deleted_at_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const t of merged.transactions) {
        const hid = t.holding_sync_id ? syncIdToNewId.get(t.holding_sync_id) ?? null : null;
        insertTx.run(
          hid,
          t.tx_type,
          t.symbol ?? null,
          t.category_id ?? null,
          t.quantity || 0,
          t.unit_price || 0,
          t.fee || 0,
          t.total_amount,
          t.currency,
          t.expense_category ?? null,
          t.note || '',
          t.tx_date,
          t.created_at || new Date().toISOString(),
          t.sync_id,
          t.updated_at_ms || Date.now(),
          t.deleted_at_ms || 0,
        );
      }

      const upsertSetting = db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`);
      const upsertMeta = db.prepare(`INSERT OR REPLACE INTO settings_meta (key, updated_at_ms) VALUES (?, ?)`);
      for (const [k, entry] of Object.entries(merged.settings || {})) {
        upsertSetting.run(k, entry.value);
        upsertMeta.run(k, entry.updated_at_ms || Date.now());
      }
      upsertSetting.run('seeded', '1');
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
};
