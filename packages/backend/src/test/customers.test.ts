import "dotenv/config";

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { build } from "../app";

describe("Customer API", () => {

  let app: any;

  beforeAll(async () => {
    app = await build();
  });

  afterAll(async () => {
    await app.close();
  });

  it("should register a new customer", async () => {

    const response = await app.inject({
      method: "POST",
      url: "/api/customers/register",
      payload: {
        walletAddress: "0x1234567890123456789012345678901234567890",
        firstName: "John",
        lastName: "Doe",
        email: "john@example.com",
        dateOfBirth: "1990-01-01",
        nationality: "US",
      },
    });

    expect(response.statusCode).toBe(201);

    const body = response.json();

    expect(body).toHaveProperty("customerId");

  });

  it("should reject duplicate registration", async () => {

    const payload = {
      walletAddress: "0x1234567890123456789012345678901234567890",
      firstName: "John",
      lastName: "Doe",
      email: "john@example.com",
      dateOfBirth: "1990-01-01",
      nationality: "US",
    };

    await app.inject({
      method: "POST",
      url: "/api/customers/register",
      payload,
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/customers/register",
      payload,
    });

    expect(response.statusCode).toBe(400);

  });

});