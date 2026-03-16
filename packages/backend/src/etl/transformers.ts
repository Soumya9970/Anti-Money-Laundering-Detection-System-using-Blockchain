/**
 * ETL Transformers — Pure data transformation functions
 * for risk bucketing, volume aggregation, and pattern analysis.
 */

export interface TransactionRecord {
  id: string;
  fromAddress: string;
  toAddress: string;
  amount: number | { toNumber?: () => number };
  riskScore: number;
  isFlagged: boolean;
  status: string;
  category: string;
  timestamp: Date;
}

export interface RiskBucket {
  LOW: number;
  MEDIUM: number;
  HIGH: number;
  CRITICAL: number;
}

export interface VelocityMetrics {
  walletAddress: string;
  txCount: number;
  windowMinutes: number;
  avgAmount: number;
  totalVolume: number;
}

export interface CategoryBreakdown {
  [category: string]: { count: number; volume: number };
}

export interface NetworkMetrics {
  uniqueCounterparties: number;
  concentrationRatio: number; // % of volume to top counterparty
  totalVolume: number;
}

/* ----------------------------------------------------------------
   Risk Bucketing
   ---------------------------------------------------------------- */

export function bucketRiskScores(transactions: TransactionRecord[]): RiskBucket {
  const buckets: RiskBucket = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };

  for (const tx of transactions) {
    const score = tx.riskScore;
    if (score < 30) buckets.LOW++;
    else if (score < 60) buckets.MEDIUM++;
    else if (score < 80) buckets.HIGH++;
    else buckets.CRITICAL++;
  }

  return buckets;
}

/* ----------------------------------------------------------------
   Velocity Metrics — per-wallet transaction frequency
   ---------------------------------------------------------------- */

export function computeVelocityMetrics(
  transactions: TransactionRecord[],
  walletAddress: string,
  windowMinutes: number = 60
): VelocityMetrics {
  const now = new Date();
  const windowStart = new Date(now.getTime() - windowMinutes * 60 * 1000);

  const walletTxs = transactions.filter(
    (tx) =>
      (tx.fromAddress.toLowerCase() === walletAddress.toLowerCase() ||
        tx.toAddress.toLowerCase() === walletAddress.toLowerCase()) &&
      new Date(tx.timestamp) >= windowStart
  );

  const amounts = walletTxs.map((tx) =>
    typeof tx.amount === "object" && tx.amount?.toNumber
      ? tx.amount.toNumber()
      : Number(tx.amount)
  );

  const totalVolume = amounts.reduce((s, a) => s + a, 0);
  const avgAmount = amounts.length > 0 ? totalVolume / amounts.length : 0;

  return {
    walletAddress,
    txCount: walletTxs.length,
    windowMinutes,
    avgAmount,
    totalVolume,
  };
}

/* ----------------------------------------------------------------
   Category Aggregation
   ---------------------------------------------------------------- */

export function aggregateByCategory(
  transactions: TransactionRecord[]
): CategoryBreakdown {
  const breakdown: CategoryBreakdown = {};

  for (const tx of transactions) {
    const cat = tx.category || "UNKNOWN";
    if (!breakdown[cat]) breakdown[cat] = { count: 0, volume: 0 };
    breakdown[cat].count++;
    breakdown[cat].volume +=
      typeof tx.amount === "object" && (tx.amount as any)?.toNumber
        ? (tx.amount as any).toNumber()
        : Number(tx.amount);
  }

  return breakdown;
}

/* ----------------------------------------------------------------
   Network Metrics — counterparty analysis for a wallet
   ---------------------------------------------------------------- */

export function computeNetworkMetrics(
  transactions: TransactionRecord[],
  walletAddress: string
): NetworkMetrics {
  const addr = walletAddress.toLowerCase();
  const counterpartyVolume: Record<string, number> = {};

  let totalVolume = 0;

  for (const tx of transactions) {
    const from = tx.fromAddress.toLowerCase();
    const to = tx.toAddress.toLowerCase();
    const amt =
      typeof tx.amount === "object" && (tx.amount as any)?.toNumber
        ? (tx.amount as any).toNumber()
        : Number(tx.amount);

    if (from === addr) {
      counterpartyVolume[to] = (counterpartyVolume[to] || 0) + amt;
      totalVolume += amt;
    } else if (to === addr) {
      counterpartyVolume[from] = (counterpartyVolume[from] || 0) + amt;
      totalVolume += amt;
    }
  }

  const counterparties = Object.keys(counterpartyVolume);
  const maxVolume = Math.max(...Object.values(counterpartyVolume), 0);
  const concentrationRatio =
    totalVolume > 0 ? (maxVolume / totalVolume) * 100 : 0;

  return {
    uniqueCounterparties: counterparties.length,
    concentrationRatio: Math.round(concentrationRatio * 100) / 100,
    totalVolume,
  };
}
