/**
 * ETL Aggregator — Scheduled aggregation jobs
 *
 * Computes hourly/daily transaction summaries and risk snapshots,
 * storing results in the data warehouse tables.
 */

import { PrismaClient } from "@prisma/client";
import {
  bucketRiskScores,
  aggregateByCategory,
  TransactionRecord,
} from "./transformers";

let lastRunAt: Date | null = null;
let totalRecordsProcessed = 0;
let isRunning = false;
let intervalHandle: ReturnType<typeof setInterval> | null = null;

export function getETLStatus() {
  return {
    lastRunAt,
    totalRecordsProcessed,
    isRunning,
    schedulerActive: intervalHandle !== null,
  };
}

/* ----------------------------------------------------------------
   Run Aggregation for a given time window
   ---------------------------------------------------------------- */

export async function runAggregation(prisma: PrismaClient): Promise<{
  summariesCreated: number;
  snapshotsCreated: number;
  recordsProcessed: number;
}> {
  if (isRunning) {
    return { summariesCreated: 0, snapshotsCreated: 0, recordsProcessed: 0 };
  }

  isRunning = true;

  try {
    const now = new Date();
    let summariesCreated = 0;
    let recordsProcessed = 0;

    // --- HOURLY SUMMARY ---
    const hourStart = new Date(now);
    hourStart.setMinutes(0, 0, 0);
    const hourEnd = new Date(hourStart);
    hourEnd.setHours(hourEnd.getHours() + 1);

    const hourlySummary = await buildSummary(
      prisma,
      hourStart,
      hourEnd,
      "HOURLY"
    );
    if (hourlySummary) {
      summariesCreated++;
      recordsProcessed += hourlySummary.totalCount;
    }

    // --- DAILY SUMMARY ---
    const dayStart = new Date(now);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);

    const dailySummary = await buildSummary(
      prisma,
      dayStart,
      dayEnd,
      "DAILY"
    );
    if (dailySummary) {
      summariesCreated++;
      recordsProcessed += dailySummary.totalCount;
    }

    // --- RISK SNAPSHOT ---
    const customers = await prisma.customer.findMany({
      select: { riskScore: true, riskCategory: true },
    });

    const riskDist = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
    let totalScore = 0;
    for (const c of customers) {
      totalScore += c.riskScore;
      if (c.riskCategory in riskDist) {
        riskDist[c.riskCategory as keyof typeof riskDist]++;
      }
    }

    await prisma.riskSnapshot.create({
      data: {
        snapshotAt: now,
        lowCount: riskDist.LOW,
        mediumCount: riskDist.MEDIUM,
        highCount: riskDist.HIGH,
        criticalCount: riskDist.CRITICAL,
        avgScore: customers.length > 0 ? totalScore / customers.length : 0,
      },
    });

    lastRunAt = now;
    totalRecordsProcessed += recordsProcessed;
    isRunning = false;

    return {
      summariesCreated,
      snapshotsCreated: 1,
      recordsProcessed,
    };
  } catch (error) {
    isRunning = false;
    throw error;
  }
}

/* ----------------------------------------------------------------
   Build a single TransactionSummary for a period
   ---------------------------------------------------------------- */

async function buildSummary(
  prisma: PrismaClient,
  periodStart: Date,
  periodEnd: Date,
  periodType: string
) {
  const transactions = await prisma.transaction.findMany({
    where: {
      timestamp: { gte: periodStart, lt: periodEnd },
    },
  });

  if (transactions.length === 0) return null;

  const txRecords: TransactionRecord[] = transactions.map((tx) => ({
    id: tx.id,
    fromAddress: tx.fromAddress,
    toAddress: tx.toAddress,
    amount: Number(tx.amount),
    riskScore: tx.riskScore,
    isFlagged: tx.isFlagged,
    status: tx.status,
    category: tx.category,
    timestamp: tx.timestamp,
  }));

  const totalVolume = txRecords.reduce((s, tx) => s + (tx.amount as number), 0);
  const avgRisk =
    txRecords.reduce((s, tx) => s + tx.riskScore, 0) / txRecords.length;
  const flaggedCount = txRecords.filter((tx) => tx.isFlagged).length;
  const approvedCount = txRecords.filter(
    (tx) => tx.status === "APPROVED"
  ).length;
  const rejectedCount = txRecords.filter(
    (tx) => tx.status === "REJECTED"
  ).length;

  const uniqueSenders = new Set(txRecords.map((tx) => tx.fromAddress)).size;
  const uniqueReceivers = new Set(txRecords.map((tx) => tx.toAddress)).size;

  const categoryBreakdown = aggregateByCategory(txRecords);

  // Upsert so re-runs don't create duplicates
  const result = await prisma.transactionSummary.upsert({
    where: {
      periodStart_periodType: { periodStart, periodType },
    },
    create: {
      periodStart,
      periodEnd,
      periodType,
      totalCount: txRecords.length,
      totalVolume,
      avgRiskScore: avgRisk,
      flaggedCount,
      approvedCount,
      rejectedCount,
      uniqueSenders,
      uniqueReceivers,
      categoryBreakdown,
    },
    update: {
      totalCount: txRecords.length,
      totalVolume,
      avgRiskScore: avgRisk,
      flaggedCount,
      approvedCount,
      rejectedCount,
      uniqueSenders,
      uniqueReceivers,
      categoryBreakdown,
    },
  });

  return result;
}

/* ----------------------------------------------------------------
   Scheduler — start/stop periodic aggregation
   ---------------------------------------------------------------- */

export function startScheduler(
  prisma: PrismaClient,
  intervalMs: number = 60 * 60 * 1000 // default: 1 hour
) {
  if (intervalHandle) return; // already running

  console.log(
    `📊 ETL Scheduler started (interval: ${intervalMs / 1000}s)`
  );

  // Run immediately on start
  runAggregation(prisma).catch((err) =>
    console.error("ETL aggregation error:", err)
  );

  intervalHandle = setInterval(() => {
    runAggregation(prisma).catch((err) =>
      console.error("ETL aggregation error:", err)
    );
  }, intervalMs);
}

export function stopScheduler() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
    console.log("📊 ETL Scheduler stopped");
  }
}
