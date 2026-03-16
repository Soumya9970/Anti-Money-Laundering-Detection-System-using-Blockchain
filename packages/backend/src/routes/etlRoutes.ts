/**
 * ETL API Routes — endpoints for data engineering operations
 */

import { FastifyPluginAsync } from "fastify";
import { PrismaClient } from "@prisma/client";
import { runAggregation, getETLStatus } from "../etl/aggregator";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

const etlRoutes: FastifyPluginAsync = async (fastify) => {

  /* -------- ETL Pipeline Status -------- */

  fastify.get("/status", async () => {
    const status = getETLStatus();

    const [summaryCount, snapshotCount, anomalyCount] = await Promise.all([
      fastify.prisma.transactionSummary.count(),
      fastify.prisma.riskSnapshot.count(),
      fastify.prisma.anomalyLog.count(),
    ]);

    return {
      pipeline: "AML Data Engineering Pipeline",
      ...status,
      warehouse: {
        transactionSummaries: summaryCount,
        riskSnapshots: snapshotCount,
        anomalyLogs: anomalyCount,
      },
    };
  });

  /* -------- Trigger Manual Aggregation -------- */

  fastify.post("/run", async () => {
    const result = await runAggregation(fastify.prisma);
    return {
      message: "ETL aggregation completed",
      ...result,
    };
  });

  /* -------- Query Transaction Summaries -------- */

  fastify.get("/summaries", async (request) => {
    const { periodType, startDate, endDate, limit } = request.query as {
      periodType?: string;
      startDate?: string;
      endDate?: string;
      limit?: string;
    };

    const where: any = {};
    if (periodType) where.periodType = periodType;
    if (startDate || endDate) {
      where.periodStart = {};
      if (startDate) where.periodStart.gte = new Date(startDate);
      if (endDate) where.periodStart.lte = new Date(endDate);
    }

    const summaries = await fastify.prisma.transactionSummary.findMany({
      where,
      orderBy: { periodStart: "desc" },
      take: parseInt(limit || "50"),
    });

    return { summaries, count: summaries.length };
  });

  /* -------- Query Risk Snapshots -------- */

  fastify.get("/risk-snapshots", async (request) => {
    const { startDate, endDate, limit } = request.query as {
      startDate?: string;
      endDate?: string;
      limit?: string;
    };

    const where: any = {};
    if (startDate || endDate) {
      where.snapshotAt = {};
      if (startDate) where.snapshotAt.gte = new Date(startDate);
      if (endDate) where.snapshotAt.lte = new Date(endDate);
    }

    const snapshots = await fastify.prisma.riskSnapshot.findMany({
      where,
      orderBy: { snapshotAt: "desc" },
      take: parseInt(limit || "50"),
    });

    return { snapshots, count: snapshots.length };
  });

  /* -------- Query Anomaly Logs -------- */

  fastify.get("/anomalies", async (request) => {
    const { walletAddress, anomalyType, severity, limit } =
      request.query as {
        walletAddress?: string;
        anomalyType?: string;
        severity?: string;
        limit?: string;
      };

    const where: any = {};
    if (walletAddress) where.walletAddress = walletAddress;
    if (anomalyType) where.anomalyType = anomalyType;
    if (severity) where.severity = severity;

    const anomalies = await fastify.prisma.anomalyLog.findMany({
      where,
      orderBy: { detectedAt: "desc" },
      take: parseInt(limit || "50"),
    });

    return { anomalies, count: anomalies.length };
  });
};

export default etlRoutes;
