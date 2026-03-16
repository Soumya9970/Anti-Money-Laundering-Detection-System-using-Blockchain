import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";
import { detectAnomalies } from "../etl/anomalyDetector";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

/* ---------------- Validation Schemas ---------------- */

const submitTransactionSchema = z.object({
  from: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  to: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  amount: z.string().or(z.number()).transform((v) => String(v)),
  category: z.string().min(1),
  description: z.string().optional(),
});

/* ---------------- Routes ---------------- */

const transactionRoutes: FastifyPluginAsync = async (fastify) => {

  /* -------- Submit a new transaction -------- */

  fastify.post("/", async (request, reply) => {
    try {
      const data = submitTransactionSchema.parse(request.body);

      const txId = `TX-${Date.now()}-${Math.random()
        .toString(36)
        .substr(2, 6)
        .toUpperCase()}`;

      // Calculate risk score based on amount and patterns
      const amount = parseFloat(data.amount);
      let riskScore = 0;

      if (amount > 10) riskScore += 30;
      if (amount > 50) riskScore += 20;
      if (amount > 100) riskScore += 20;

      const isFlagged = riskScore > 50;
      const status = isFlagged ? "UNDER_REVIEW" : "PENDING";

      const transaction = await fastify.prisma.transaction.create({
        data: {
          txId,
          fromAddress: data.from,
          toAddress: data.to,
          amount: parseFloat(data.amount),
          category: data.category,
          riskScore,
          isFlagged,
          status,
        },
      });

      // Create flags if flagged
      if (isFlagged) {
        const flags = [];
        if (amount > 10) flags.push({ type: "LARGE_AMOUNT", reason: "Transaction exceeds 10 ETH threshold", severity: "MEDIUM" as const });
        if (amount > 50) flags.push({ type: "HIGH_AMOUNT", reason: "Transaction exceeds 50 ETH threshold", severity: "HIGH" as const });
        if (amount > 100) flags.push({ type: "CRITICAL_AMOUNT", reason: "Transaction exceeds 100 ETH threshold", severity: "CRITICAL" as const });

        await fastify.prisma.transactionFlag.createMany({
          data: flags.map((flag) => ({
            transactionId: transaction.id,
            ...flag,
          })),
        });
      }

      // --- Stream Processing: Real-time anomaly detection ---
      let anomalies: any[] = [];
      try {
        anomalies = await detectAnomalies(
          fastify.prisma,
          transaction.id,
          data.from,
          data.to,
          parseFloat(data.amount)
        );
      } catch (err) {
        fastify.log.warn(`Anomaly detection error (non-blocking): ${err}`);
      }

      return reply.code(201).send({
        message: "Transaction submitted successfully",
        transaction: {
          id: transaction.id,
          txId: transaction.txId,
          status: transaction.status,
          riskScore: transaction.riskScore,
          isFlagged: transaction.isFlagged,
        },
        anomalies: anomalies.length > 0 ? anomalies : undefined,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.code(400).send({ error: error.issues });
      }

      fastify.log.error(error);
      return reply.code(500).send({ error: "Internal server error" });
    }
  });

  /* -------- List transactions (with filters) -------- */

  fastify.get("/", async (request, reply) => {
    const { address, status, flagged, limit } = request.query as {
      address?: string;
      status?: string;
      flagged?: string;
      limit?: string;
    };

    const where: any = {};

    if (address) {
      where.OR = [
        { fromAddress: address },
        { toAddress: address },
      ];
    }

    if (status) {
      where.status = status;
    }

    if (flagged === "true") {
      where.isFlagged = true;
    }

    const transactions = await fastify.prisma.transaction.findMany({
      where,
      include: {
        flags: true,
        sender: {
          select: {
            firstName: true,
            lastName: true,
            walletAddress: true,
            customerId: true,
          },
        },
        receiver: {
          select: {
            firstName: true,
            lastName: true,
            walletAddress: true,
            customerId: true,
          },
        },
      },
      orderBy: { timestamp: "desc" },
      take: parseInt(limit || "50"),
    });

    return {
      transactions,
      count: transactions.length,
    };
  });

  /* -------- Get flagged transactions for admin review -------- */

  fastify.get("/flagged/list", async (request, reply) => {
    const transactions = await fastify.prisma.transaction.findMany({
      where: {
        isFlagged: true,
        status: { in: ["PENDING", "UNDER_REVIEW"] },
      },
      include: {
        flags: true,
        sender: {
          select: {
            firstName: true,
            lastName: true,
            walletAddress: true,
            customerId: true,
            riskScore: true,
          },
        },
        receiver: {
          select: {
            firstName: true,
            lastName: true,
            walletAddress: true,
            customerId: true,
            riskScore: true,
          },
        },
      },
      orderBy: { timestamp: "desc" },
    });

    // Transform for admin panel
    const formattedTransactions = transactions.map((tx) => ({
      id: tx.id,
      txId: tx.txId,
      from: {
        address: tx.fromAddress,
        name: tx.sender ? `${tx.sender.firstName} ${tx.sender.lastName}` : "Unknown",
      },
      to: {
        address: tx.toAddress,
        name: tx.receiver ? `${tx.receiver.firstName} ${tx.receiver.lastName}` : "Unknown",
      },
      amount: tx.amount.toString(),
      currency: tx.currency,
      category: tx.category,
      status: tx.status,
      amlChecks: {
        riskScore: tx.riskScore,
        flags: tx.flags.map((f) => ({
          type: f.type,
          reason: f.reason,
          severity: f.severity.toLowerCase(),
        })),
      },
      timestamp: tx.timestamp,
    }));

    return {
      transactions: formattedTransactions,
      count: formattedTransactions.length,
    };
  });

  /* -------- Review a transaction (approve/reject) -------- */

  fastify.put("/:txId/review", async (request, reply) => {
    const { txId } = request.params as { txId: string };
    const { approved } = request.body as { approved: boolean };

    const transaction = await fastify.prisma.transaction.findUnique({
      where: { txId },
    });

    if (!transaction) {
      return reply.code(404).send({ error: "Transaction not found" });
    }

    const updated = await fastify.prisma.transaction.update({
      where: { txId },
      data: {
        status: approved ? "APPROVED" : "REJECTED",
        reviewedAt: new Date(),
      },
    });

    return {
      message: `Transaction ${approved ? "approved" : "rejected"}`,
      transaction: updated,
    };
  });

  /* -------- Analyze transaction risk (pre-submit check) -------- */

  fastify.post("/analyze", async (request, reply) => {
    try {
      const data = submitTransactionSchema.parse(request.body);
      const amount = parseFloat(data.amount);

      let riskScore = Math.floor(Math.random() * 20); // base noise
      const flags: string[] = [];

      if (amount > 10) {
        riskScore += 25;
        flags.push("Large transaction amount (>10 ETH)");
      }
      if (amount > 50) {
        riskScore += 20;
        flags.push("Very large transaction amount (>50 ETH)");
      }
      if (amount > 100) {
        riskScore += 20;
        flags.push("Critical transaction amount (>100 ETH)");
      }

      // Check sender risk
      const sender = await fastify.prisma.customer.findUnique({
        where: { walletAddress: data.from },
      });

      if (sender && sender.riskScore > 60) {
        riskScore += 15;
        flags.push("Sender has elevated risk score");
      }

      if (!sender || !sender.isVerified) {
        riskScore += 10;
        flags.push("Sender KYC not verified");
      }

      riskScore = Math.min(riskScore, 100);
      const recommendation = riskScore > 70 ? "review" : "approved";

      return {
        riskScore,
        flags,
        recommendation,
      };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.code(400).send({ error: error.issues });
      }
      return reply.code(500).send({ error: "Internal server error" });
    }
  });
};

export default transactionRoutes;