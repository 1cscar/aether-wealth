import { CurrencyCode } from '../types';

export function makeQuoteKey(categoryId: string, symbol: string): string {
  return `${categoryId}:${symbol.trim().toUpperCase()}`;
}

export function getAssetQuoteCurrency(
  categoryId: string,
  fallback: CurrencyCode = 'TWD',
): CurrencyCode {
  if (categoryId === 'tw_stock') return 'TWD';
  if (categoryId === 'us_stock') return 'USD';
  if (categoryId === 'crypto') return 'USDT';
  return fallback;
}

export function formatMoney(
  value: number,
  currency: CurrencyCode = 'TWD',
  options?: { compact?: boolean; decimals?: number; showSign?: boolean },
): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : options?.showSign && value > 0 ? '+' : '';
  const prefix = currency === 'TWD' ? 'NT$' : currency === 'USDT' ? 'USDT ' : '$';

  if (options?.compact && abs >= 1_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000).toFixed(2)}M`;
  }

  let decimals = options?.decimals;
  if (decimals === undefined) {
    if (currency === 'TWD') {
      decimals = abs >= 1000 ? 0 : 2;
    } else {
      decimals = abs >= 100 ? 2 : abs >= 1 ? 2 : 4;
    }
  }

  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);

  return `${sign}${prefix}${formatted}`;
}

export function formatUnitPrice(price: number, currency: CurrencyCode): string {
  const abs = Math.abs(price);
  let decimals = 2;
  if (currency === 'TWD') {
    decimals = abs >= 100 ? 2 : 2;
  } else {
    decimals = abs >= 1000 ? 2 : abs >= 1 ? 2 : 4;
  }
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(price);
  const prefix = currency === 'TWD' ? 'NT$' : currency === 'USDT' ? 'USDT ' : 'USD ';
  return `${prefix}${formatted}`;
}

export function formatQuantity(qty: number): string {
  if (Number.isInteger(qty)) {
    return new Intl.NumberFormat('en-US').format(qty);
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 6,
  }).format(qty);
}

export function formatPercent(pct: number, showSign = true): string {
  const sign = pct > 0 && showSign ? '+' : pct < 0 ? '-' : '';
  return `${sign}${Math.abs(pct).toFixed(2)}%`;
}

export function formatRelativeTime(timestamp: number | null): string {
  if (!timestamp) return '等待中';
  const diffMs = Date.now() - timestamp;
  if (diffMs < 1000) return `${Math.max(10, diffMs)}ms 前`;
  if (diffMs < 60_000) return `${Math.floor(diffMs / 1000)}s 前`;
  return new Date(timestamp).toLocaleTimeString('zh-TW', { hour12: false });
}
