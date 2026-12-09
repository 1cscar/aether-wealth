import { LiveQuote, ProviderHealth, SubscriptionTarget } from './types.js';

export class ManualProvider {
  private targets: SubscriptionTarget[] = [];

  constructor(private onQuote: (quote: LiveQuote) => void) {}

  public getHealth(): ProviderHealth {
    return {
      provider: 'manual',
      label: '自訂 / 現金資產',
      status: 'connected',
      mode: 'Static / Manual Valuation',
      lastUpdateAt: Date.now(),
      lastError: null,
      subscribedCount: this.targets.length,
      ticksPerMinute: 0,
    };
  }

  public setSubscriptions(targets: SubscriptionTarget[]): void {
    this.targets = targets;
    const now = Date.now();
    for (const t of targets) {
      const price = t.manualPrice ?? 1;
      this.onQuote({
        key: t.key,
        symbol: t.symbol,
        categoryId: t.categoryId,
        name: t.displayName,
        price,
        prevClose: price,
        change: 0,
        changePercent: 0,
        currency: t.currency,
        provider: 'manual',
        updatedAt: now,
        isLiveStream: false,
      });
    }
  }
}
