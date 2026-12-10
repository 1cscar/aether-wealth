import { EnrichedHolding, Holding, Transaction } from '../types';

export function getTodayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMatchingTradeTxs(
  holding: Pick<Holding, 'id' | 'symbol' | 'category_id'>,
  transactions: Transaction[],
): Transaction[] {
  const symUpper = holding.symbol.toUpperCase();
  return transactions.filter(
    (t) =>
      (t.tx_type === 'buy' || t.tx_type === 'sell') &&
      (t.holding_id === holding.id ||
        ((t.symbol || '').toUpperCase() === symUpper && t.category_id === holding.category_id)),
  );
}

export function getHoldingLastTxDate(
  holding: Pick<Holding, 'id' | 'symbol' | 'category_id' | 'last_tx_date' | 'created_at'>,
  transactions: Transaction[],
): string {
  const matched = getMatchingTradeTxs(holding, transactions).sort((a, b) => {
    const cmp = (b.tx_date || '').localeCompare(a.tx_date || '');
    return cmp !== 0 ? cmp : b.id - a.id;
  });
  if (matched.length > 0 && matched[0].tx_date) {
    return matched[0].tx_date;
  }
  return holding.last_tx_date || holding.created_at?.slice(0, 10) || getTodayDateStr();
}

export interface HoldingSnapshotAtDate {
  quantity: number;
  avgCost: number;
  costNative: number;
  realizedPnlNative: number;
}

interface PositionCheckpoint {
  date: string;
  qty: number;
  avgCost: number;
  realizedPnl: number;
}

function replayTradeCheckpoints(
  holding: Pick<Holding, 'id' | 'symbol' | 'category_id' | 'quantity' | 'avg_cost' | 'last_tx_date' | 'created_at'>,
  transactions: Transaction[],
): PositionCheckpoint[] {
  const matched = getMatchingTradeTxs(holding, transactions).sort((a, b) => {
    const cmp = (a.tx_date || '').localeCompare(b.tx_date || '');
    return cmp !== 0 ? cmp : a.id - b.id;
  });

  if (matched.length === 0) {
    const anchorDate =
      holding.last_tx_date || holding.created_at?.slice(0, 10) || getTodayDateStr();
    return [
      {
        date: anchorDate,
        qty: holding.quantity,
        avgCost: holding.avg_cost,
        realizedPnl: 0,
      },
    ];
  }

  let qty = 0;
  let avgCost = 0;
  let realizedPnl = 0;
  const byDate = new Map<string, PositionCheckpoint>();

  for (const tx of matched) {
    const txQty = Number(tx.quantity || 0);
    const txPx = Number(tx.unit_price || 0);
    const txFee = Number(tx.fee || 0);
    const dateKey = tx.tx_date || getTodayDateStr();

    if (tx.tx_type === 'buy' && txQty > 0) {
      const nextQty = qty + txQty;
      avgCost = nextQty > 0 ? (qty * avgCost + txQty * txPx + txFee) / nextQty : txPx;
      qty = nextQty;
    } else if (tx.tx_type === 'sell' && txQty > 0) {
      const sellQty = qty > 0 ? Math.min(txQty, qty) : txQty;
      realizedPnl += (txPx - avgCost) * sellQty - txFee;
      qty = Math.max(0, qty - sellQty);
      if (qty === 0) avgCost = 0;
    }

    byDate.set(dateKey, {
      date: dateKey,
      qty,
      avgCost,
      realizedPnl,
    });
  }

  const checkpoints = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  const last = checkpoints[checkpoints.length - 1];

  // Reconcile latest checkpoint against current live holding state when edited manually
  if (
    last &&
    (Math.abs(last.qty - holding.quantity) > 1e-6 ||
      Math.abs(last.avgCost - holding.avg_cost) > 1e-6)
  ) {
    const targetDate = holding.last_tx_date && holding.last_tx_date > last.date
      ? holding.last_tx_date
      : last.date;
    if (targetDate === last.date) {
      last.qty = holding.quantity;
      last.avgCost = holding.avg_cost;
    } else {
      checkpoints.push({
        date: targetDate,
        qty: holding.quantity,
        avgCost: holding.avg_cost,
        realizedPnl: last.realizedPnl,
      });
    }
  }

  return checkpoints;
}

export function buildHoldingPositionResolver(
  holding: Pick<Holding, 'id' | 'symbol' | 'category_id' | 'quantity' | 'avg_cost' | 'last_tx_date' | 'created_at'>,
  transactions: Transaction[],
): (dateKey: string) => HoldingSnapshotAtDate {
  const checkpoints = replayTradeCheckpoints(holding, transactions);
  return (dateKey: string): HoldingSnapshotAtDate => {
    if (checkpoints.length === 0 || dateKey < checkpoints[0].date) {
      return {
        quantity: 0,
        avgCost: 0,
        costNative: 0,
        realizedPnlNative: 0,
      };
    }
    let chosen = checkpoints[0];
    for (let i = 1; i < checkpoints.length; i += 1) {
      if (checkpoints[i].date <= dateKey) {
        chosen = checkpoints[i];
      } else {
        break;
      }
    }
    return {
      quantity: chosen.qty,
      avgCost: chosen.avgCost,
      costNative: chosen.qty * chosen.avgCost,
      realizedPnlNative: chosen.realizedPnl,
    };
  };
}

export function computeRealizedPnlByHolding(
  holdings: EnrichedHolding[],
  transactions: Transaction[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const h of holdings) {
    const cps = replayTradeCheckpoints(h, transactions);
    out[h.quoteKey] = cps.length > 0 ? cps[cps.length - 1].realizedPnl : 0;
  }
  return out;
}
