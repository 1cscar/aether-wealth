import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = process.env.AETHER_DATA_DIR
  ? path.resolve(process.env.AETHER_DATA_DIR)
  : path.resolve(__dirname, '../../data');

const DB_PATH = path.join(DATA_DIR, 'portfolio.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS asset_categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    quote_provider TEXT NOT NULL,
    default_currency TEXT NOT NULL,
    color TEXT NOT NULL,
    is_enabled INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    sync_id TEXT NOT NULL DEFAULT '',
    updated_at_ms INTEGER NOT NULL DEFAULT 0,
    deleted_at_ms INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS holdings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol TEXT NOT NULL,
    display_name TEXT NOT NULL,
    category_id TEXT NOT NULL,
    market TEXT NOT NULL DEFAULT '',
    quote_currency TEXT NOT NULL,
    quantity REAL NOT NULL,
    avg_cost REAL NOT NULL,
    manual_price REAL,
    logo_url TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    sync_id TEXT NOT NULL DEFAULT '',
    updated_at_ms INTEGER NOT NULL DEFAULT 0,
    deleted_at_ms INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY(category_id) REFERENCES asset_categories(id)
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    holding_id INTEGER,
    tx_type TEXT NOT NULL,
    symbol TEXT,
    category_id TEXT,
    quantity REAL NOT NULL DEFAULT 0,
    unit_price REAL NOT NULL DEFAULT 0,
    fee REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL,
    currency TEXT NOT NULL,
    expense_category TEXT,
    note TEXT NOT NULL DEFAULT '',
    tx_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    sync_id TEXT NOT NULL DEFAULT '',
    updated_at_ms INTEGER NOT NULL DEFAULT 0,
    deleted_at_ms INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY(holding_id) REFERENCES holdings(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings_meta (
    key TEXT PRIMARY KEY,
    updated_at_ms INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS lightsplit_auth (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    client_id TEXT NOT NULL DEFAULT '',
    redirect_uri TEXT NOT NULL DEFAULT '',
    access_token TEXT NOT NULL DEFAULT '',
    refresh_token TEXT NOT NULL DEFAULT '',
    expires_at INTEGER NOT NULL DEFAULT 0,
    user_label TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );
`);

function ensureColumn(table: string, col: string, ddl: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === col)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
  }
}

ensureColumn('holdings', 'logo_url', `TEXT NOT NULL DEFAULT ''`);
for (const tbl of ['asset_categories', 'holdings', 'transactions']) {
  ensureColumn(tbl, 'sync_id', `TEXT NOT NULL DEFAULT ''`);
  ensureColumn(tbl, 'updated_at_ms', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn(tbl, 'deleted_at_ms', `INTEGER NOT NULL DEFAULT 0`);
}

function backfillSyncMeta() {
  const nowMs = Date.now();
  const cats = db.prepare(`SELECT id, sync_id, updated_at_ms FROM asset_categories`).all() as Array<{
    id: string;
    sync_id: string;
    updated_at_ms: number;
  }>;
  const updCat = db.prepare(`UPDATE asset_categories SET sync_id = ?, updated_at_ms = ? WHERE id = ?`);
  for (const c of cats) {
    if (!c.sync_id || !c.updated_at_ms) {
      updCat.run(c.sync_id || `cat:${c.id}`, c.updated_at_ms || nowMs, c.id);
    }
  }

  for (const tbl of ['holdings', 'transactions'] as const) {
    const rows = db.prepare(`SELECT id, sync_id, updated_at_ms FROM ${tbl}`).all() as Array<{
      id: number;
      sync_id: string;
      updated_at_ms: number;
    }>;
    const upd = db.prepare(`UPDATE ${tbl} SET sync_id = ?, updated_at_ms = ? WHERE id = ?`);
    for (const r of rows) {
      if (!r.sync_id || !r.updated_at_ms) {
        upd.run(r.sync_id || crypto.randomUUID(), r.updated_at_ms || nowMs, r.id);
      }
    }
  }
}

export function ensureDefaultCategoriesAndSettings(): void {
  const nowMs = Date.now();
  const defaultCategories = [
    { id: 'tw_stock', name: '台股', quote_provider: 'twse', default_currency: 'TWD', color: '#5e6ad2', sort_order: 1 },
    { id: 'us_stock', name: '美股', quote_provider: 'yahoo', default_currency: 'USD', color: '#38bdf8', sort_order: 2 },
    { id: 'crypto', name: '加密貨幣', quote_provider: 'binance', default_currency: 'USDT', color: '#a78bfa', sort_order: 3 },
    { id: 'cash', name: '現金與其他', quote_provider: 'manual', default_currency: 'TWD', color: '#94a3b8', sort_order: 4 },
  ];

  const insertCat = db.prepare(`
    INSERT OR IGNORE INTO asset_categories (id, name, quote_provider, default_currency, color, is_enabled, sort_order, sync_id, updated_at_ms, deleted_at_ms)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, 0)
  `);
  for (const cat of defaultCategories) {
    insertCat.run(
      cat.id,
      cat.name,
      cat.quote_provider,
      cat.default_currency,
      cat.color,
      cat.sort_order,
      `cat:${cat.id}`,
      nowMs,
    );
  }
  // Ensure existing crypto category defaults to USDT
  db.prepare(`UPDATE asset_categories SET default_currency = 'USDT' WHERE id = 'crypto' AND default_currency = 'USD'`).run();

  const defaultSettings: Array<[string, string]> = [
    ['display_currency', 'TWD'],
    ['color_scheme', 'us'],
    ['refresh_interval_ms', '200'],
    ['theme', 'black'],
    ['lightsplit_selected_ledger_id', ''],
    ['lightsplit_selected_ledger_name', ''],
  ];
  const insertSetting = db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`);
  const insertMeta = db.prepare(`INSERT OR IGNORE INTO settings_meta (key, updated_at_ms) VALUES (?, ?)`);
  for (const [key, value] of defaultSettings) {
    insertSetting.run(key, value);
    insertMeta.run(key, 1);
  }

  // Ensure stable device_id
  const deviceRow = db.prepare(`SELECT value FROM settings WHERE key = 'device_id'`).get() as { value: string } | undefined;
  if (!deviceRow?.value) {
    insertSetting.run('device_id', crypto.randomUUID());
  }
}

export function seedDemoData(force = false): void {
  ensureDefaultCategoriesAndSettings();

  const seededRow = db.prepare(`SELECT value FROM settings WHERE key = 'seeded'`).get() as { value: string } | undefined;
  const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM holdings WHERE deleted_at_ms = 0`).get() as { cnt: number };

  if (!force && (seededRow?.value === '1' || countRow.cnt > 0)) {
    backfillSyncMeta();
    return;
  }

  const now = new Date().toISOString();
  const nowMs = Date.now();
  const today = now.slice(0, 10);
  const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10);

  if (force) {
    db.exec(`DELETE FROM transactions; DELETE FROM holdings;`);
  }

  const demoHoldings = [
    { symbol: '2330', display_name: '台積電', category_id: 'tw_stock', market: 'tse', quote_currency: 'TWD', quantity: 500, avg_cost: 980, manual_price: null, notes: '長期核心半導體持股' },
    { symbol: '0050', display_name: '元大台灣50', category_id: 'tw_stock', market: 'tse', quote_currency: 'TWD', quantity: 2000, avg_cost: 175, manual_price: null, notes: '台灣大盤市值型 ETF' },
    { symbol: 'NVDA', display_name: 'NVIDIA Corp.', category_id: 'us_stock', market: 'NASDAQ', quote_currency: 'USD', quantity: 28, avg_cost: 124.5, manual_price: null, notes: 'AI 算力核心' },
    { symbol: 'AAPL', display_name: 'Apple Inc.', category_id: 'us_stock', market: 'NASDAQ', quote_currency: 'USD', quantity: 18, avg_cost: 215.0, manual_price: null, notes: '消費科技龍頭' },
    { symbol: 'VOO', display_name: 'Vanguard S&P 500 ETF', category_id: 'us_stock', market: 'NYSE', quote_currency: 'USD', quantity: 12, avg_cost: 495.0, manual_price: null, notes: '美國標普500指數' },
    { symbol: 'BTCUSDT', display_name: 'Bitcoin (BTC)', category_id: 'crypto', market: 'BINANCE', quote_currency: 'USDT', quantity: 0.18, avg_cost: 44500, manual_price: null, notes: '數位黃金核心配置' },
    { symbol: 'ETHUSDT', display_name: 'Ethereum (ETH)', category_id: 'crypto', market: 'BINANCE', quote_currency: 'USDT', quantity: 2.4, avg_cost: 2450, manual_price: null, notes: '智能合約公鏈' },
    { symbol: 'SOLUSDT', display_name: 'Solana (SOL)', category_id: 'crypto', market: 'BINANCE', quote_currency: 'USDT', quantity: 25, avg_cost: 132, manual_price: null, notes: '高吞吐公鏈衛星倉位' },
    { symbol: 'TWD-CASH', display_name: '台幣備用金帳戶', category_id: 'cash', market: 'BANK', quote_currency: 'TWD', quantity: 280000, avg_cost: 1, manual_price: 1, notes: '活存緊急預備金與待投入銀彈' },
  ];

  const insertHolding = db.prepare(`
    INSERT INTO holdings (symbol, display_name, category_id, market, quote_currency, quantity, avg_cost, manual_price, logo_url, notes, created_at, updated_at, sync_id, updated_at_ms, deleted_at_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, 0)
  `);

  const insertTx = db.prepare(`
    INSERT INTO transactions (holding_id, tx_type, symbol, category_id, quantity, unit_price, fee, total_amount, currency, expense_category, note, tx_date, created_at, sync_id, updated_at_ms, deleted_at_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);

  for (const h of demoHoldings) {
    const res = insertHolding.run(
      h.symbol,
      h.display_name,
      h.category_id,
      h.market,
      h.quote_currency,
      h.quantity,
      h.avg_cost,
      h.manual_price,
      h.notes,
      now,
      now,
      `seed:holding:${h.category_id}:${h.symbol}`,
      nowMs,
    );
    const holdingId = Number(res.lastInsertRowid);
    if (h.category_id !== 'cash') {
      insertTx.run(
        holdingId,
        'buy',
        h.symbol,
        h.category_id,
        h.quantity,
        h.avg_cost,
        0,
        h.quantity * h.avg_cost,
        h.quote_currency,
        null,
        '初始建倉部位',
        daysAgo(45),
        now,
        `seed:tx:buy:${h.category_id}:${h.symbol}`,
        nowMs,
      );
    }
  }

  const sampleCashflow = [
    { key: 'inc1', tx_type: 'income', amount: 95000, currency: 'TWD', cat: '薪資收入', note: '本月固定薪資入帳', date: daysAgo(12) },
    { key: 'exp1', tx_type: 'expense', amount: 24500, currency: 'TWD', cat: '居住房租', note: '房租與水電管理費', date: daysAgo(10) },
    { key: 'exp2', tx_type: 'expense', amount: 4280, currency: 'TWD', cat: '餐飲飲食', note: '平日午晚餐與咖啡', date: daysAgo(5) },
    { key: 'exp3', tx_type: 'expense', amount: 1850, currency: 'TWD', cat: '交通通勤', note: '高鐵與通勤月票', date: daysAgo(3) },
    { key: 'exp4', tx_type: 'expense', amount: 1290, currency: 'TWD', cat: '數位訂閱', note: '雲端服務與影音訂閱', date: today },
    { key: 'div1', tx_type: 'dividend', amount: 4250, currency: 'TWD', cat: null, note: '台積電季度現金股利', date: daysAgo(18) },
  ];

  for (const cf of sampleCashflow) {
    insertTx.run(
      null,
      cf.tx_type,
      cf.tx_type === 'dividend' ? '2330' : null,
      cf.tx_type === 'dividend' ? 'tw_stock' : 'cash',
      0,
      0,
      0,
      cf.amount,
      cf.currency,
      cf.cat,
      cf.note,
      cf.date,
      now,
      `seed:cf:${cf.key}`,
      nowMs,
    );
  }

  db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('seeded', '1')`).run();
  backfillSyncMeta();
}

export function initDatabase(): void {
  ensureDefaultCategoriesAndSettings();
  db.prepare(`UPDATE holdings SET quote_currency = 'USDT' WHERE category_id = 'crypto' AND quote_currency = 'USD'`).run();
  backfillSyncMeta();
}

initDatabase();
