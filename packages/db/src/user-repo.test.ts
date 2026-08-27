import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaUserRepo } from "./user-repo";

const createdAt = new Date("2026-08-01T00:00:00Z");

describe("createPrismaUserRepo", () => {
  it("finds an existing user by phone", async () => {
    const row = {
      id: "u1",
      role: "customer",
      fullName: "Asha Rao",
      phone: "+919886100000",
      email: "asha@example.com",
      zoneIds: [],
      verified: false,
      createdAt,
    };
    const prisma = { user: { findUnique: vi.fn(async () => row) } } as unknown as PrismaClient;

    const found = await createPrismaUserRepo(prisma).findByPhone("+919886100000");

    expect(found).toEqual({ ...row, createdAt: createdAt.toISOString() });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { phone: "+919886100000" } });
  });

  it("returns null when no user has that phone", async () => {
    const prisma = { user: { findUnique: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaUserRepo(prisma).findByPhone("+919886100000")).toBeNull();
  });

  it("omits email when the row has none", async () => {
    const row = {
      id: "u1",
      role: "customer",
      fullName: "New Customer",
      phone: "+919886100000",
      email: null,
      zoneIds: [],
      verified: false,
      createdAt,
    };
    const prisma = { user: { findUnique: vi.fn(async () => row) } } as unknown as PrismaClient;
    const found = await createPrismaUserRepo(prisma).findByPhone("+919886100000");
    expect(found).not.toHaveProperty("email");
  });

  it("creates a customer with a placeholder name when none is given", async () => {
    const created = {
      id: "u2",
      role: "customer",
      fullName: "New Customer",
      phone: "+919886199999",
      email: null,
      zoneIds: [],
      verified: false,
      createdAt,
    };
    const prisma = { user: { create: vi.fn(async () => created) } } as unknown as PrismaClient;

    const user = await createPrismaUserRepo(prisma).createCustomer({ phone: "+919886199999" });

    expect(user.fullName).toBe("New Customer");
    expect(user.role).toBe("customer");
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: { phone: "+919886199999", fullName: "New Customer", role: "customer", zoneIds: [] },
    });
  });

  it("creates a customer with the given name when provided", async () => {
    const created = {
      id: "u3",
      role: "customer",
      fullName: "Vikram Shetty",
      phone: "+919886188888",
      email: null,
      zoneIds: [],
      verified: false,
      createdAt,
    };
    const prisma = { user: { create: vi.fn(async () => created) } } as unknown as PrismaClient;

    const user = await createPrismaUserRepo(prisma).createCustomer({
      phone: "+919886188888",
      fullName: "Vikram Shetty",
    });

    expect(user.fullName).toBe("Vikram Shetty");
  });
});
