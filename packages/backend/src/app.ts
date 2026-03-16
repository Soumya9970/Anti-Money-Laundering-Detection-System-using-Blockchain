import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";

import customerRoutes from "./routes/customers";

dotenv.config();

export async function build() {
  const fastify = Fastify();

  const prisma = new PrismaClient({
    datasourceUrl: process.env.DATABASE_URL,
  });

  fastify.decorate("prisma", prisma);

  await fastify.register(cors);
  await fastify.register(jwt, {
    secret: process.env.JWT_SECRET || "test-secret",
  });

  await fastify.register(customerRoutes, {
    prefix: "/api/customers",
  });

  return fastify;
}