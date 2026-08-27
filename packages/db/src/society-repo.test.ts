import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaSocietyRepo } from "./society-repo";

describe("createPrismaSocietyRepo", () => {
  it("maps rows to Society, omitting null optional fields, ordered by name", async () => {
    const createdAt = new Date("2026-08-01T00:00:00Z");
    const prisma = {
      society: {
        findMany: vi.fn(async () => [
          {
            id: "s1",
            name: "Prestige Lakeside Habitat",
            zoneId: "z1",
            gateContactName: "Security Desk",
            gateContactProxyToken: "ct_gate_1",
            accessProtocol: "OTP at gate",
            communityDiscountPct: 10,
            createdAt,
          },
        ]),
      },
    } as unknown as PrismaClient;

    const out = await createPrismaSocietyRepo(prisma).listByZone("z1");

    expect(out).toEqual([
      {
        id: "s1",
        name: "Prestige Lakeside Habitat",
        zoneId: "z1",
        gateContactName: "Security Desk",
        gateContactProxyToken: "ct_gate_1",
        accessProtocol: "OTP at gate",
        communityDiscountPct: 10,
        createdAt: createdAt.toISOString(),
      },
    ]);
    expect(prisma.society.findMany).toHaveBeenCalledWith({
      where: { zoneId: "z1" },
      orderBy: { name: "asc" },
    });
  });

  it("omits optional gate-contact fields entirely when the row has none", async () => {
    const createdAt = new Date("2026-08-01T00:00:00Z");
    const prisma = {
      society: {
        findMany: vi.fn(async () => [
          {
            id: "s2",
            name: "Sobha Dream Acres",
            zoneId: "z1",
            gateContactName: null,
            gateContactProxyToken: null,
            accessProtocol: null,
            communityDiscountPct: null,
            createdAt,
          },
        ]),
      },
    } as unknown as PrismaClient;

    const out = await createPrismaSocietyRepo(prisma).listByZone("z1");

    expect(out).toEqual([{ id: "s2", name: "Sobha Dream Acres", zoneId: "z1", createdAt: createdAt.toISOString() }]);
    expect(Object.keys(out[0]!)).not.toContain("gateContactPhone");
  });

  it("returns an empty list when a zone has no onboarded societies", async () => {
    const prisma = { society: { findMany: vi.fn(async () => []) } } as unknown as PrismaClient;
    expect(await createPrismaSocietyRepo(prisma).listByZone("z9")).toEqual([]);
  });
});
