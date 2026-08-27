import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaSocietyRepo } from "./society-repo";

const row = (over: Partial<Record<string, unknown>> = {}) => ({
  id: "s1",
  name: "Prestige Lakeside Habitat",
  zoneId: "z1",
  line: "Prestige Lakeside Habitat, Varthur Road",
  pincode: "560103",
  lat: 12.9716,
  lng: 77.5946,
  gateContactName: "Security Desk",
  gateContactProxyToken: "ct_gate_1",
  accessProtocol: "OTP at gate",
  communityDiscountPct: 10,
  createdAt: new Date("2026-08-01T00:00:00Z"),
  ...over,
});

describe("createPrismaSocietyRepo", () => {
  it("maps rows to Society (incl. line/pincode/geo), ordered by name", async () => {
    const prisma = { society: { findMany: vi.fn(async () => [row()]) } } as unknown as PrismaClient;

    const out = await createPrismaSocietyRepo(prisma).listByZone("z1");

    expect(out).toEqual([
      {
        id: "s1",
        name: "Prestige Lakeside Habitat",
        zoneId: "z1",
        line: "Prestige Lakeside Habitat, Varthur Road",
        pincode: "560103",
        geo: { lat: 12.9716, lng: 77.5946 },
        gateContactName: "Security Desk",
        gateContactProxyToken: "ct_gate_1",
        accessProtocol: "OTP at gate",
        communityDiscountPct: 10,
        createdAt: "2026-08-01T00:00:00.000Z",
      },
    ]);
    expect(prisma.society.findMany).toHaveBeenCalledWith({
      where: { zoneId: "z1" },
      orderBy: { name: "asc" },
    });
  });

  it("omits optional gate-contact fields entirely when the row has none", async () => {
    const prisma = {
      society: {
        findMany: vi.fn(async () => [
          row({
            id: "s2",
            name: "Sobha Dream Acres",
            gateContactName: null,
            gateContactProxyToken: null,
            accessProtocol: null,
            communityDiscountPct: null,
          }),
        ]),
      },
    } as unknown as PrismaClient;

    const out = await createPrismaSocietyRepo(prisma).listByZone("z1");

    expect(out).toEqual([
      {
        id: "s2",
        name: "Sobha Dream Acres",
        zoneId: "z1",
        line: "Prestige Lakeside Habitat, Varthur Road",
        pincode: "560103",
        geo: { lat: 12.9716, lng: 77.5946 },
        createdAt: "2026-08-01T00:00:00.000Z",
      },
    ]);
    expect(Object.keys(out[0]!)).not.toContain("gateContactPhone");
  });

  it("returns an empty list when a zone has no onboarded societies", async () => {
    const prisma = { society: { findMany: vi.fn(async () => []) } } as unknown as PrismaClient;
    expect(await createPrismaSocietyRepo(prisma).listByZone("z9")).toEqual([]);
  });

  it("search() does a case-insensitive contains match on name", async () => {
    const findMany = vi.fn(async () => [row()]);
    const prisma = { society: { findMany } } as unknown as PrismaClient;

    const out = await createPrismaSocietyRepo(prisma).search("prestige");

    expect(out).toHaveLength(1);
    expect(findMany).toHaveBeenCalledWith({
      where: { name: { contains: "prestige", mode: "insensitive" } },
      orderBy: { name: "asc" },
    });
  });

  it("getById() returns the mapped society or null", async () => {
    const prisma = {
      society: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => (where.id === "s1" ? row() : null)) },
    } as unknown as PrismaClient;

    const repo = createPrismaSocietyRepo(prisma);
    expect((await repo.getById("s1"))?.line).toBe("Prestige Lakeside Habitat, Varthur Road");
    expect(await repo.getById("nope")).toBeNull();
  });
});
