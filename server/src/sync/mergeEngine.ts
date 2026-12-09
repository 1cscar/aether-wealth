export type CurrencyCode = 'TWD' | 'USD' | 'USDT';

export interface SyncCategory {
  id: string;
  name: string;
  quote_provider: 'twse' | 'yahoo' | 'binance' | 'manual';
  default_currency: CurrencyCode;
  color: string;
  is_enabled: number;
  sort_order: number;
  sync_id: string;
  updated_at_ms: number;
  deleted_at_ms: number;
}

export interface SyncHolding {
  sync_id: string;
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
  updated_at_ms: number;
  deleted_at_ms: number;
}

export interface SyncTransaction {
  sync_id: string;
  holding_sync_id: string | null;
  tx_type: 'buy' | 'sell' | 'dividend' | 'expense' | 'income' | 'transfer';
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
  updated_at_ms: number;
  deleted_at_ms: number;
}

export interface SyncSettingEntry {
  value: string;
  updated_at_ms: number;
}

export interface SyncQuoteEntry {
  key: string;
  symbol: string;
  categoryId: string;
  name: string;
  price: number;
  prevClose: number;
  change: number;
  changePercent: number;
  currency: CurrencyCode;
  provider: string;
  updatedAt: number;
}

export interface SyncSnapshot {
  schemaVersion: 1;
  deviceId: string;
  syncedAt: number;
  fxRate: number;
  categories: SyncCategory[];
  holdings: SyncHolding[];
  transactions: SyncTransaction[];
  settings: Record<string, SyncSettingEntry>;
  quoteCache: Record<string, SyncQuoteEntry>;
}

export interface MergeResult {
  merged: SyncSnapshot;
  stats: {
    categoriesCount: number;
    holdingsCount: number;
    transactionsCount: number;
    conflictsResolved: number;
    changedRemote: boolean;
  };
}

function recordTimestamp(item: { updated_at_ms: number; deleted_at_ms: number }): number {
  return Math.max(item.updated_at_ms || 0, item.deleted_at_ms || 0);
}

function mergeListByKey<T extends { updated_at_ms: number; deleted_at_ms: number }>(
  localList: T[],
  remoteList: T[],
  getKey: (item: T) => string,
): { merged: T[]; conflicts: number } {
  const map = new Map<string, T>();
  let conflicts = 0;

  for (const item of remoteList) {
    map.set(getKey(item), item);
  }

  for (const localItem of localList) {
    const k = getKey(localItem);
    const remoteItem = map.get(k);
    if (!remoteItem) {
      map.set(k, localItem);
      continue;
    }

    const lt = recordTimestamp(localItem);
    const rt = recordTimestamp(remoteItem);
    if (lt !== rt) conflicts += 1;

    if (lt >= rt) {
      // Preserve whichever side has a resolved logo_url if missing on winner
      if (
        'logo_url' in localItem &&
        'logo_url' in remoteItem &&
        !(localItem as unknown as SyncHolding).logo_url &&
        (remoteItem as unknown as SyncHolding).logo_url
      ) {
        map.set(k, { ...localItem, logo_url: (remoteItem as unknown as SyncHolding).logo_url });
      } else {
        map.set(k, localItem);
      }
    }
  }

  return { merged: Array.from(map.values()), conflicts };
}

export function mergeSnapshots(local: SyncSnapshot, remote: SyncSnapshot | null): MergeResult {
  if (!remote) {
    return {
      merged: { ...local, syncedAt: Date.now() },
      stats: {
        categoriesCount: local.categories.filter((c) => c.deleted_at_ms === 0).length,
        holdingsCount: local.holdings.filter((h) => h.deleted_at_ms === 0).length,
        transactionsCount: local.transactions.filter((t) => t.deleted_at_ms === 0).length,
        conflictsResolved: 0,
        changedRemote: true,
      },
    };
  }

  const catRes = mergeListByKey(local.categories || [], remote.categories || [], (c) => c.id);
  const holdRes = mergeListByKey(
    local.holdings || [],
    remote.holdings || [],
    (h) => `${h.category_id}:${h.symbol.toUpperCase()}`,
  );
  const txRes = mergeListByKey(
    local.transactions || [],
    remote.transactions || [],
    (t) => t.sync_id,
  );

  const mergedSettings: Record<string, SyncSettingEntry> = { ...(remote.settings || {}) };
  let settingsConflicts = 0;
  for (const [k, lEntry] of Object.entries(local.settings || {})) {
    const rEntry = mergedSettings[k];
    if (!rEntry) {
      mergedSettings[k] = lEntry;
    } else if ((lEntry.updated_at_ms || 0) >= (rEntry.updated_at_ms || 0)) {
      if (lEntry.value !== rEntry.value) settingsConflicts += 1;
      mergedSettings[k] = lEntry;
    } else {
      settingsConflicts += 1;
    }
  }

  const mergedQuotes: Record<string, SyncQuoteEntry> = { ...(remote.quoteCache || {}) };
  for (const [k, q] of Object.entries(local.quoteCache || {})) {
    const rq = mergedQuotes[k];
    if (!rq || (q.updatedAt || 0) >= (rq.updatedAt || 0)) {
      mergedQuotes[k] = q;
    }
  }

  const merged: SyncSnapshot = {
    schemaVersion: 1,
    deviceId: local.deviceId,
    syncedAt: Date.now(),
    fxRate: local.fxRate > 15 ? local.fxRate : remote.fxRate || 32.5,
    categories: catRes.merged,
    holdings: holdRes.merged,
    transactions: txRes.merged,
    settings: mergedSettings,
    quoteCache: mergedQuotes,
  };

  const remoteFingerprint = JSON.stringify({
    c: remote.categories,
    h: remote.holdings,
    t: remote.transactions,
    s: remote.settings,
  });
  const mergedFingerprint = JSON.stringify({
    c: merged.categories,
    h: merged.holdings,
    t: merged.transactions,
    s: merged.settings,
  });

  return {
    merged,
    stats: {
      categoriesCount: merged.categories.filter((c) => c.deleted_at_ms === 0).length,
      holdingsCount: merged.holdings.filter((h) => h.deleted_at_ms === 0).length,
      transactionsCount: merged.transactions.filter((t) => t.deleted_at_ms === 0).length,
      conflictsResolved: catRes.conflicts + holdRes.conflicts + txRes.conflicts + settingsConflicts,
      changedRemote: remoteFingerprint !== mergedFingerprint || Object.keys(local.quoteCache || {}).length > 0,
    },
  };
}
