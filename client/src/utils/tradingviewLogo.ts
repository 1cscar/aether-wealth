const TV_CDN_BASE = 'https://s3-symbol-logo.tradingview.com';

const US_LOGO_SLUGS: Record<string, string> = {
  NVDA: 'nvidia',
  AAPL: 'apple',
  MSFT: 'microsoft',
  GOOGL: 'alphabet',
  GOOG: 'alphabet',
  AMZN: 'amazon',
  META: 'meta-platforms',
  TSLA: 'tesla',
  AMD: 'advanced-micro-devices',
  TSM: 'tsmc',
  VOO: 'vanguard',
  VTI: 'vanguard',
  VT: 'vanguard',
  QQQ: 'invesco',
  SPY: 'spdr',
  IVV: 'ishares',
  SOXX: 'ishares',
  SMH: 'vaneck',
  NFLX: 'netflix',
  AVGO: 'broadcom',
  INTC: 'intel',
  COIN: 'coinbase',
  MSTR: 'microstrategy',
  ORCL: 'oracle',
  CRM: 'salesforce',
  ADBE: 'adobe',
  COST: 'costco',
  JPM: 'jpmorgan-chase',
  V: 'visa',
  MA: 'mastercard',
  DIS: 'walt-disney',
  UBER: 'uber',
  PLTR: 'palantir',
  ARM: 'arm-holdings',
  QCOM: 'qualcomm',
  MU: 'micron-technology',
  ASML: 'asml',
  LLY: 'eli-lilly',
  UNH: 'unitedhealth-group',
  'BRK.B': 'berkshire-hathaway',
  'BRK-B': 'berkshire-hathaway',
};

const TW_LOGO_SLUGS: Record<string, string> = {
  '2330': 'tsmc',
  '2317': 'hon-hai',
  '2454': 'mediatek',
  '2308': 'delta-electronics',
  '2881': 'fubon-financial',
  '2882': 'cathay-financial',
  '0050': 'yuanta',
  '0056': 'yuanta',
  '00878': 'cathay-financial',
  '00919': 'capital-investment-trust',
  '00929': 'fuh-hwa',
  '2303': 'united-microelectronics',
  '3711': 'ase-technology',
  '2412': 'chunghwa-telecom',
  '2891': 'ctbc-financial',
  '2886': 'mega-financial',
  '2884': 'e-sun-financial',
  '1216': 'uni-president',
  '2002': 'china-steel',
  '1301': 'formosa-plastics',
  '1303': 'nan-ya-plastics',
  '3008': 'largan-precision',
  '2382': 'quanta-computer',
  '3231': 'wistron',
  '2357': 'asus',
  '6669': 'wiwynn',
  '2379': 'realtek',
  '3034': 'novatek',
  '2395': 'advantech',
  '2603': 'evergreen-marine',
};

export function resolveTradingViewLogoClient(
  symbol: string,
  categoryId: string,
  currency?: string,
): string {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return '';

  if (categoryId === 'cash') {
    const isUsd = currency === 'USD' || currency === 'USDT' || clean.includes('USD');
    return `${TV_CDN_BASE}/country/${isUsd ? 'US' : 'TW'}--big.svg`;
  }

  if (categoryId === 'crypto') {
    const base = clean.replace(/(USDT|USDC|BUSD|USD)$/, '');
    if (!base) return '';
    return `${TV_CDN_BASE}/crypto/XTVC${base}--big.svg`;
  }

  if (categoryId === 'tw_stock') {
    const code = clean.replace(/\.TWO?$/i, '');
    const slug = TW_LOGO_SLUGS[code];
    return slug ? `${TV_CDN_BASE}/${slug}--big.svg` : '';
  }

  const slug = US_LOGO_SLUGS[clean];
  return slug ? `${TV_CDN_BASE}/${slug}--big.svg` : '';
}
