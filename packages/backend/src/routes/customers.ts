import { FastifyPluginAsync, FastifyInstance } from "fastify";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient;
  }
}

/* ---------------- Validation Schema ---------------- */

const registerSchema = z.object({
  walletAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  dateOfBirth: z.string().transform((str) => new Date(str)),
  nationality: z.string().length(2),
  idType: z.string().optional(),
  idNumber: z.string().optional(),
});

/* ---------------- Routes ---------------- */

const customerRoutes: FastifyPluginAsync = async (fastify) => {
  /* -------- Register new customer -------- */

  fastify.post("/register", async (request, reply) => {
    try {
      const data = registerSchema.parse(request.body);

      const existing = await fastify.prisma.customer.findUnique({
        where: { walletAddress: data.walletAddress },
      });

      if (existing) {
        return reply.code(400).send({
          error: "Customer already registered",
        });
      }

      const customerId = `CUS-${Date.now()}-${Math.random()
        .toString(36)
        .substr(2, 6)
        .toUpperCase()}`;

      const customer = await fastify.prisma.customer.create({
        data: {
          ...data,
          customerId,
          kycStatus: "PENDING",
          isVerified: false,
        },
      });

      return reply.code(201).send({
        message: "Customer registered successfully",
        customer: {
          id: customer.id,
          customerId: customer.customerId,
          walletAddress: customer.walletAddress,
          kycStatus: customer.kycStatus,
        },
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return reply.code(400).send({
          error: error.issues,
        });
      }

      fastify.log.error(error);

      return reply.code(500).send({
        error: "Internal server error",
      });
    }
  });

  /* -------- Get customer by wallet address -------- */

  fastify.get("/by-wallet/:walletAddress", async (request, reply) => {
    const { walletAddress } = request.params as { walletAddress: string };

    const customer = await fastify.prisma.customer.findUnique({
      where: { walletAddress },
      include: {
        riskFactors: true,
        sentTransactions: {
          take: 10,
          orderBy: { timestamp: "desc" },
        },
      },
    });

    if (!customer) {
      return reply.code(404).send({
        error: "Customer not found",
      });
    }

    return customer;
  });

  /* -------- Get customer -------- */

  fastify.get("/:customerId", async (request, reply) => {
    const { customerId } = request.params as { customerId: string };

    const customer = await fastify.prisma.customer.findUnique({
      where: { customerId },
      include: {
        riskFactors: true,
        sentTransactions: {
          take: 10,
          orderBy: { timestamp: "desc" },
        },
      },
    });

    if (!customer) {
      return reply.code(404).send({
        error: "Customer not found",
      });
    }

    return customer;
  });

  /* -------- Verify KYC -------- */

  fastify.post("/:customerId/verify", async (request, reply) => {
    const { customerId } = request.params as { customerId: string };
    const { approved } = request.body as { approved: boolean };

    const customer = await fastify.prisma.customer.update({
      where: { customerId },
      data: {
        kycStatus: approved ? "APPROVED" : "REJECTED",
        isVerified: approved,
      },
    });

    return {
      message: `KYC ${approved ? "approved" : "rejected"}`,
      customer,
    };
  });

  /* -------- Update risk score -------- */

  fastify.put("/:customerId/risk", async (request, reply) => {
    const { customerId } = request.params as { customerId: string };
    const { score, factors } = request.body as {
      score: number;
      factors?: string[];
    };

    let riskCategory: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

    if (score < 30) riskCategory = "LOW";
    else if (score < 60) riskCategory = "MEDIUM";
    else if (score < 85) riskCategory = "HIGH";
    else riskCategory = "CRITICAL";

    const customer = await fastify.prisma.customer.update({
      where: { customerId },
      data: {
        riskScore: score,
        riskCategory,
      },
    });

    if (factors && factors.length > 0) {
      await fastify.prisma.riskFactor.createMany({
        data: factors.map((factor) => ({
          customerId: customer.id,
          factor,
          weight: Math.floor(score / factors.length),
        })),
      });
    }

    return {
      message: "Risk score updated",
      customer,
    };
  });
};

export default customerRoutes;