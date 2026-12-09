export type ProviderName = 'binance' | 'twse' | 'yahoo' | 'manual';
export type HistoryRange = '1D' | '1W' | '1M' | '3M' | '1Y' | 'ALL';
export type CurrencyCode = 'TWD' | 'USD' | 'USDT';

export interface LiveQuote {
  key: string; // e.g. "tw_stock:2330", "us_stock:NVDA", "crypto:BTCUSDT"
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
  provider: ProviderName;
  updatedAt: number; // ms epoch
  sourceTimestamp?: number;
  isLiveStream: boolean;
}

export interface HistoricalPoint {
  time: number; // ms epoch
  label: string;
  close: number;
  open?: number;
  high?: number;
  low?: number;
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

export interface ProviderHealth {
  provider: ProviderName;
  label: string;
  status: 'connected' | 'polling' | 'degraded' | 'offline';
  mode: string;
  lastUpdateAt: number | null;
  lastError: string | null;
  subscribedCount: number;
  ticksPerMinute: number;
}

export interface SubscriptionTarget {
  key: string;
  symbol: string;
  categoryId: string;
  market: string;
  displayName: string;
  currency: CurrencyCode;
  manualPrice: number | null;
}

export function makeQuoteKey(categoryId: string, symbol: string): string {
  return `${categoryId}:${symbol.trim().toUpperCase()}`;
}
