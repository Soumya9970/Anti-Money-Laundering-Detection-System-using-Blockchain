/**
 * Real-Time Anomaly Detector — Stream processing layer
 *
 * Runs inline on each transaction submission to detect:
 * 1. Velocity spikes (too many txs per hour)
 * 2. Amount deviation (>3σ from wallet average)
 * 3. Round-amount patterns (common in laundering)
 * 4. Fan-out detection (rapid transfers to many unique recipients)
 */

import { PrismaClient } from "@prisma/client";

export interface AnomalyResult {
  anomalyType: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  details: Record<string, any>;
}

const VELOCITY_THRESHOLD = 5; // max txs per hour before flagging
const DEVIATION_MULTIPLIER = 3; // standard deviations
const FAN_OUT_THRESHOLD = 4; // unique recipients in 1 hour
const ROUND_AMOUNT_CANDIDATES = [1, 5, 10, 25, 50, 100, 500, 1000];

export async function detectAnomalies(
  prisma: PrismaClient,
  transactionId: string,
  fromAddress: string,
  toAddress: string,
  amount: number
): Promise<AnomalyResult[]> {
  const anomalies: AnomalyResult[] = [];
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

  // Fetch recent transactions from this sender
  const recentTxs = await prisma.transaction.findMany({
    where: {
      fromAddress,
      timestamp: { gte: oneHourAgo },
    },
    orderBy: { timestamp: "desc" },
  });

  // ------ 1. VELOCITY CHECK ------
  if (recentTxs.length >= VELOCITY_THRESHOLD) {
    anomalies.push({
      anomalyType: "VELOCITY_SPIKE",
      severity: recentTxs.length >= VELOCITY_THRESHOLD * 2 ? "CRITICAL" : "HIGH",
      details: {
        txCountLastHour: recentTxs.length,
        threshold: VELOCITY_THRESHOLD,
        message: `Wallet sent ${recentTxs.length} transactions in the last hour (threshold: ${VELOCITY_THRESHOLD})`,
      },
    });
  }

  // ------ 2. AMOUNT DEVIATION ------
  const historicalTxs = await prisma.transaction.findMany({
    where: { fromAddress },
    select: { amount: true },
    take: 100,
    orderBy: { timestamp: "desc" },
  });

  if (historicalTxs.length >= 3) {
    const amounts = historicalTxs.map((tx) => Number(tx.amount));
    const mean = amounts.reduce((s, a) => s + a, 0) / amounts.length;
    const variance =
      amounts.reduce((s, a) => s + Math.pow(a - mean, 2), 0) / amounts.length;
    const stdDev = Math.sqrt(variance);

    if (stdDev > 0 && Math.abs(amount - mean) > DEVIATION_MULTIPLIER * stdDev) {
      anomalies.push({
        anomalyType: "AMOUNT_DEVIATION",
        severity: Math.abs(amount - mean) > 5 * stdDev ? "CRITICAL" : "HIGH",
        details: {
          transactionAmount: amount,
          historicalMean: Math.round(mean * 10000) / 10000,
          standardDeviation: Math.round(stdDev * 10000) / 10000,
          deviationMultiple:
            Math.round((Math.abs(amount - mean) / stdDev) * 100) / 100,
          message: `Amount ${amount} ETH deviates ${Math.round((Math.abs(amount - mean) / stdDev) * 100) / 100}σ from wallet average of ${Math.round(mean * 10000) / 10000} ETH`,
        },
      });
    }
  }

  // ------ 3. ROUND-AMOUNT DETECTION ------
  if (
    ROUND_AMOUNT_CANDIDATES.includes(amount) ||
    (amount > 1 && amount === Math.floor(amount) && amount % 5 === 0)
  ) {
    anomalies.push({
      anomalyType: "ROUND_AMOUNT",
      severity: amount >= 100 ? "HIGH" : "MEDIUM",
      details: {
        amount,
        message: `Suspiciously round amount: ${amount} ETH (common in structuring/laundering)`,
      },
    });
  }

  // ------ 4. FAN-OUT DETECTION ------
  const recentRecipients = await prisma.transaction.findMany({
    where: {
      fromAddress,
      timestamp: { gte: oneHourAgo },
    },
    select: { toAddress: true },
    distinct: ["toAddress"],
  });

  if (recentRecipients.length >= FAN_OUT_THRESHOLD) {
    anomalies.push({
      anomalyType: "FAN_OUT",
      severity:
        recentRecipients.length >= FAN_OUT_THRESHOLD * 2 ? "CRITICAL" : "HIGH",
      details: {
        uniqueRecipients: recentRecipients.length,
        threshold: FAN_OUT_THRESHOLD,
        timeWindowMinutes: 60,
        message: `Wallet sent to ${recentRecipients.length} unique recipients in the last hour (threshold: ${FAN_OUT_THRESHOLD})`,
      },
    });
  }

  // ------ LOG ANOMALIES ------
  if (anomalies.length > 0) {
    await prisma.anomalyLog.createMany({
      data: anomalies.map((a) => ({
        transactionId,
        walletAddress: fromAddress,
        anomalyType: a.anomalyType,
        severity: a.severity,
        details: a.details,
      })),
    });
  }

  return anomalies;
}
