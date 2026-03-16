import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";

dotenv.config();

const prisma = new PrismaClient();

const fastify = Fastify({
  logger: {
    level: "info",
    transport: {
      target: "pino-pretty",
      options: {
        translateTime: "HH:MM:ss Z",
        ignore: "pid,hostname",
      },
    },
  },
});

/* ---------------- Plugins ---------------- */

fastify.register(cors, {
  origin: process.env.FRONTEND_URL || "http://localhost:3000",
  credentials: true,
});

fastify.register(jwt, {
  secret: process.env.JWT_SECRET || "change-this-secret",
});

fastify.register(swagger, {
  swagger: {
    info: {
      title: "AML System API",
      description: "Anti-Money Laundering System API Documentation",
      version: "2.0.0",
    },
    host: "localhost:3001",
    schemes: ["http"],
    consumes: ["application/json"],
    produces: ["application/json"],
  },
});

fastify.register(swaggerUi, {
  routePrefix: "/docs",
  uiConfig: {
    docExpansion: "list",
    deepLinking: false,
  },
});

/* ---------------- Decorators ---------------- */

fastify.decorate("prisma", prisma);

/* ---------------- Health Check ---------------- */

fastify.get("/health", async () => {
  return {
    status: "OK",
    timestamp: new Date().toISOString(),
    version: "2.0.0",
  };
});

/* ---------------- Routes ---------------- */

import customerRoutes from "./routes/customers";
import transactionRoutes from "./routes/transactions";
import complianceRoutes from "./routes/compliance";
import etlRoutes from "./routes/etlRoutes";
import { startScheduler } from "./etl/aggregator";

fastify.register(customerRoutes, { prefix: "/api/customers" });
fastify.register(transactionRoutes, { prefix: "/api/transactions" });
fastify.register(complianceRoutes, { prefix: "/api/compliance" });
fastify.register(etlRoutes, { prefix: "/api/etl" });

/* ---------------- Start Server ---------------- */

const start = async () => {
  try {
    const port = parseInt(process.env.PORT || "3001");

    await fastify.listen({
      port,
      host: "0.0.0.0",
    });

    console.log(`🚀 AML API Server running on port ${port}`);
    console.log(`📚 API Docs: http://localhost:${port}/docs`);

    // Start ETL aggregation scheduler (runs every hour)
    startScheduler(prisma, 60 * 60 * 1000);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();

/* ---------------- Graceful Shutdown ---------------- */

process.on("SIGINT", async () => {
  await prisma.$disconnect();
  await fastify.close();
  process.exit(0);
});