export type CurrencyCode = 'TWD' | 'USD' | 'USDT';
export type ColorScheme = 'us' | 'tw';
export type ThemeMode = 'black' | 'light';
export type HistoryRange = '1D' | '1W' | '1M' | '3M' | '1Y' | 'ALL';
export type NavTab = 'overview' | 'holdings' | 'transactions' | 'analytics' | 'expenses' | 'settings';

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
  last_tx_date?: string;
  created_at: string;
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
  display_currency: CurrencyCode;
  color_scheme: ColorScheme;
  refresh_interval_ms: number;
  theme: ThemeMode;
}

export interface LiveQuote {
  key: string;
  symbol: string;
  categoryId: string;
  name: string;
  price: number;
  prevClose: number;
  change: number;
  changePercent: number;
  dayHigh?: number;
  dayLow?: number;
  volume?: number;
  currency: CurrencyCode;
  provider: 'binance' | 'twse' | 'yahoo' | 'manual';
  updatedAt: number;
  sourceTimestamp?: number;
  isLiveStream: boolean;
}

export interface ProviderHealth {
  provider: 'binance' | 'twse' | 'yahoo' | 'manual';
  label: string;
  status: 'connected' | 'polling' | 'degraded' | 'offline';
  mode: string;
  lastUpdateAt: number | null;
  lastError: string | null;
  subscribedCount: number;
  ticksPerMinute: number;
}

export interface EnrichedHolding extends Holding {
  quoteKey: string;
  categoryName: string;
  categoryColor: string;
  livePrice: number;
  prevClose: number;
  dayChangePercent: number;
  dayChangeDisplay: number;
  marketValueNative: number;
  costBasisNative: number;
  marketValueDisplay: number;
  costBasisDisplay: number;
  unrealizedPnlDisplay: number;
  unrealizedPnlPercent: number;
  weightPercent: number;
  provider: string;
  quoteUpdatedAt: number | null;
  isLiveStream: boolean;
  sparkline: number[];
}

export interface PortfolioSummary {
  totalNetWorth: number;
  totalCost: number;
  totalUnrealizedPnl: number;
  totalUnrealizedPercent: number;
  totalDayPnl: number;
  totalDayPercent: number;
  categoryBreakdown: Array<{
    id: string;
    name: string;
    color: string;
    value: number;
    cost: number;
    pnl: number;
    weight: number;
    count: number;
  }>;
}

export interface SearchResult {
  symbol: string;
  name: string;
  categoryId: string;
  market: string;
  currency: CurrencyCode;
  price?: number;
  changePercent?: number;
  logo_url?: string;
}

export interface LightsplitStatus {
  connected: boolean;
  userLabel: string;
  expiresAt: number;
  selectedLedger: { id: string; name: string };
  toolsCount: number;
}

export interface LightsplitLedger {
  id: string;
  name: string;
  currency: string;
  memberCount?: number;
  description?: string;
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

export interface AccountStatus {
  loggedIn: boolean;
  provider: 'github' | null;
  username: string;
  name: string;
  avatarUrl: string;
  gistId: string;
  credentialPath: string;
  syncing: boolean;
  lastSyncedAt: number | null;
  lastError: string | null;
  lastStats: {
    holdingsCount: number;
    transactionsCount: number;
    conflictsResolved: number;
  } | null;
}

export type RuntimeMode = 'detecting' | 'server' | 'cloud';

export interface LocalAuthStatus {
  hasAccount: boolean;
  loggedIn: boolean;
  hasPassword?: boolean;
  accountId: string;
  spaceId: string;
  username: string;
  nickname: string;
  avatarDataUrl: string;
  storagePath: string;
  createdAt: string;
}

export interface VersionCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseNotes: string;
  releaseUrl: string;
  publishedAt: string;
  assetName: string;
  assetUrl: string;
  canAutoUpdate: boolean;
  checkError?: string;
}

export interface HistoricalPoint {
  time: number;
  label: string;
  close: number;
}

export interface PortfolioHistoryPoint {
  time: number;
  label: string;
  value: number;
  cost: number;
  realizedPnl?: number;
}

export interface HoldingDividendEstimate {
  quoteKey: string;
  symbol: string;
  displayName: string;
  categoryId: string;
  currency: CurrencyCode;
  quantity: number;
  avgCost: number;
  livePrice: number;
  hasDividend: boolean;
  status: 'confirmed' | 'estimated' | 'none';
  frequencyLabel: '月配息' | '季配息' | '半年配' | '年配息' | '不定期';
  payoutsPerYear: number;
  exDateMs: number | null;
  paymentDateMs: number | null;
  lastExDateMs: number | null;
  dividendPerShare: number;
  annualDividendPerShare: number;
  dividendYieldPercent: number;
  estimatedNextPayoutNative: number;
  estimatedAnnualPayoutNative: number;
  yieldOnCostPercent: number;
  updatedAt: number;
}
