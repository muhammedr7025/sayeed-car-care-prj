import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaPromoRepo } from "./promo-repo";

const NOW = Date.parse("2026-08-27T00:00:00Z");

describe("createPrismaPromoRepo", () => {
  it("returns the promo's percentOff/amountOffPaise when active and unexpired", async () => {
    const findFirst = vi.fn(async () => ({
      code: "WELCOME10",
      percentOff: 10,
      amountOffPaise: null,
    }));
    const prisma = { priceRule: { findFirst } } as unknown as PrismaClient;

    const result = await createPrismaPromoRepo(prisma).findActiveByCode("welcome10", NOW);

    expect(result).toEqual({ code: "WELCOME10", percentOff: 10 });
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        kind: "PROMO",
        code: { equals: "welcome10", mode: "insensitive" },
        active: true,
        expiresAt: { gt: new Date(NOW) },
      },
    });
  });

  it("returns null when no matching active/unexpired promo exists", async () => {
    const prisma = { priceRule: { findFirst: vi.fn(async () => null) } } as unknown as PrismaClient;
    expect(await createPrismaPromoRepo(prisma).findActiveByCode("NOPE", NOW)).toBeNull();
  });

  it("omits amountOffPaise when the promo is percent-based, and vice versa", async () => {
    const prisma = {
      priceRule: {
        findFirst: vi.fn(async () => ({ code: "FLAT50", percentOff: null, amountOffPaise: 5000 })),
      },
    } as unknown as PrismaClient;

    const result = await createPrismaPromoRepo(prisma).findActiveByCode("FLAT50", NOW);
    expect(result).toEqual({ code: "FLAT50", amountOffPaise: 5000 });
  });
});
