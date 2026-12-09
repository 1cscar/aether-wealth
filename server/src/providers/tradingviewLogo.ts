interface TvSymbolItem {
  symbol?: string;
  exchange?: string;
  type?: string;
  logoid?: string;
  'base-currency-logoid'?: string;
  'currency-logoid'?: string;
  currency_logoid?: string;
}

const logoCache = new Map<string, string>();

const TV_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
  Origin: 'https://www.tradingview.com',
  Referer: 'https://www.tradingview.com/',
};

function buildCdnUrl(slug?: string): string {
  if (!slug) return '';
  return `https://s3-symbol-logo.tradingview.com/${slug}--big.svg`;
}

export async function resolveTradingViewLogo(
  symbol: string,
  categoryId: string,
  market?: string,
  currency?: string,
): Promise<string> {
  const cleanSym = symbol.trim().toUpperCase();
  const cacheKey = `${categoryId}:${cleanSym}:${market || ''}`;
  if (logoCache.has(cacheKey)) {
    return logoCache.get(cacheKey)!;
  }

  if (categoryId === 'cash') {
    const isUsd = currency === 'USD' || cleanSym.includes('USD');
    const url = buildCdnUrl(isUsd ? 'country/US' : 'country/TW');
    logoCache.set(cacheKey, url);
    return url;
  }

  try {
    const queryText =
      categoryId === 'tw_stock'
        ? cleanSym.replace(/\.TWO?$/i, '')
        : cleanSym;

    const url = `https://symbol-search.tradingview.com/symbol_search/v3/?text=${encodeURIComponent(queryText)}&hl=0&lang=zh_TW&domain=production`;
    const res = await fetch(url, { headers: TV_HEADERS });
    if (!res.ok) return '';

    const data = (await res.json()) as { symbols?: TvSymbolItem[] };
    const list = data.symbols || [];
    if (list.length === 0) return '';

    let picked: TvSymbolItem | undefined;

    if (categoryId === 'tw_stock') {
      picked =
        list.find(
          (s) =>
            (s.symbol?.toUpperCase() === queryText) &&
            (s.exchange === 'TWSE' || s.exchange === 'TPEX' || s['currency-logoid'] === 'country/TW' || s.currency_logoid === 'country/TW'),
        ) ||
        list.find((s) => s.exchange === 'TWSE' || s.exchange === 'TPEX') ||
        list[0];
    } else if (categoryId === 'crypto') {
      const base = queryText.replace(/(USDT|USDC|BUSD|USD)$/, '');
      picked =
        list.find(
          (s) =>
            (s.symbol?.toUpperCase() === queryText || s.symbol?.toUpperCase() === `${base}USDT`) &&
            (s.exchange === 'Binance' || s.exchange === 'OKX' || s.type === 'spot') &&
            (s['base-currency-logoid'] || s.logoid),
        ) ||
        list.find((s) => s['base-currency-logoid'] || s.logoid) ||
        list[0];
    } else {
      picked =
        list.find(
          (s) =>
            s.symbol?.toUpperCase() === queryText &&
            ['NASDAQ', 'NYSE', 'AMEX', 'ARCA'].includes((s.exchange || '').toUpperCase()) &&
            s.logoid,
        ) ||
        list.find((s) => s.symbol?.toUpperCase() === queryText && s.logoid) ||
        list.find((s) => s.logoid) ||
        list[0];
    }

    const slug =
      categoryId === 'crypto'
        ? picked?.['base-currency-logoid'] || picked?.logoid
        : picked?.logoid || picked?.['base-currency-logoid'];

    const logoUrl = buildCdnUrl(slug);
    if (logoUrl) {
      logoCache.set(cacheKey, logoUrl);
    }
    return logoUrl;
  } catch {
    return '';
  }
}
