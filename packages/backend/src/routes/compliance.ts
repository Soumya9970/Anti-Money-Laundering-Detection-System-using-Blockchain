import { FastifyPluginAsync } from "fastify";
import { PrismaClient } from "@prisma/client";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

const complianceRoutes: FastifyPluginAsync = async (fastify) => {

  /* -------- Compliance system status with real stats -------- */

  fastify.get("/status", async (request, reply) => {
    const [
      totalCustomers,
      pendingKYC,
      flaggedTransactions,
      highRiskCustomers,
      totalTransactions,
      approvedCustomers,
    ] = await Promise.all([
      fastify.prisma.customer.count(),
      fastify.prisma.customer.count({ where: { kycStatus: "PENDING" } }),
      fastify.prisma.transaction.count({ where: { isFlagged: true, status: { in: ["PENDING", "UNDER_REVIEW"] } } }),
      fastify.prisma.customer.count({ where: { riskCategory: { in: ["HIGH", "CRITICAL"] } } }),
      fastify.prisma.transaction.count(),
      fastify.prisma.customer.count({ where: { kycStatus: "APPROVED" } }),
    ]);

    return {
      service: "AML Compliance Engine",
      status: "active",
      stats: {
        totalCustomers,
        pendingKYC,
        flaggedTransactions,
        highRiskCustomers,
        totalTransactions,
        approvedCustomers,
      },
    };
  });

  /* -------- List all customers (for admin panel) -------- */

  fastify.get("/customers", async (request, reply) => {
    const { kycStatus, riskCategory, limit } = request.query as {
      kycStatus?: string;
      riskCategory?: string;
      limit?: string;
    };

    const where: any = {};

    if (kycStatus) {
      where.kycStatus = kycStatus;
    }

    if (riskCategory) {
      where.riskCategory = riskCategory;
    }

    const customers = await fastify.prisma.customer.findMany({
      where,
      include: {
        riskFactors: true,
      },
      orderBy: { createdAt: "desc" },
      take: parseInt(limit || "50"),
    });

    return {
      customers,
      count: customers.length,
    };
  });

  /* -------- Get system alerts -------- */

  fastify.get("/alerts", async (request, reply) => {
    // Fetch recent flagged transactions as alerts
    const flaggedTx = await fastify.prisma.transaction.findMany({
      where: { isFlagged: true },
      include: {
        flags: true,
        sender: {
          select: { firstName: true, lastName: true, walletAddress: true },
        },
      },
      orderBy: { timestamp: "desc" },
      take: 20,
    });

    // Fetch recent KYC status changes
    const recentCustomers = await fastify.prisma.customer.findMany({
      where: {
        kycStatus: { in: ["APPROVED", "REJECTED"] },
      },
      orderBy: { updatedAt: "desc" },
      take: 10,
    });

    const alerts: any[] = [];

    // Convert flagged transactions to alerts
    flaggedTx.forEach((tx) => {
      const highestSeverity = tx.flags.reduce((highest, flag) => {
        const order = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
        return order[flag.severity] > order[highest] ? flag.severity : highest;
      }, "LOW" as "LOW" | "MEDIUM" | "HIGH" | "CRITICAL");

      alerts.push({
        id: `tx-${tx.id}`,
        type: highestSeverity === "CRITICAL" ? "critical" : highestSeverity === "HIGH" ? "warning" : "info",
        title: highestSeverity === "CRITICAL"
          ? "High-Risk Transaction Detected"
          : "Suspicious Transaction Flagged",
        message: `Transaction ${tx.txId} from ${tx.fromAddress.slice(0, 10)}... flagged with risk score ${tx.riskScore}`,
        timestamp: tx.timestamp,
        read: tx.status === "APPROVED" || tx.status === "REJECTED",
        actionRequired: tx.status === "PENDING" || tx.status === "UNDER_REVIEW",
      });
    });

    // Convert KYC changes to alerts
    recentCustomers.forEach((customer) => {
      alerts.push({
        id: `kyc-${customer.id}`,
        type: customer.kycStatus === "APPROVED" ? "success" : "warning",
        title: customer.kycStatus === "APPROVED"
          ? "KYC Verification Complete"
          : "KYC Verification Rejected",
        message: `${customer.firstName} ${customer.lastName} (${customer.walletAddress.slice(0, 10)}...) KYC ${customer.kycStatus.toLowerCase()}`,
        timestamp: customer.updatedAt,
        read: true,
        actionRequired: false,
      });
    });

    // Sort by timestamp descending
    alerts.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return {
      alerts,
      count: alerts.length,
    };
  });
};

export default complianceRoutes;