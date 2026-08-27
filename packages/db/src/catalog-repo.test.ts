import { describe, it, expect, vi } from "vitest";
import type { PrismaClient, ServiceCatalogItem as PrismaRow } from "@prisma/client";
import { createPrismaCatalogRepo } from "./catalog-repo";

const row = (over: Partial<PrismaRow> = {}): PrismaRow =>
  ({
    id: "svc_1",
    name: "Full Detailing",
    tier: "FULL_DETAILING",
    description: "",
    durationMinutes: 180,
    inclusions: [],
    samplePhotoStorageKeys: [],
    basePriceHatchbackPaise: 250_000,
    basePriceSedanPaise: 300_000,
    basePriceSuvPaise: 380_000,
    basePriceLuxuryPaise: 500_000,
    active: true,
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
    ...over,
  }) as PrismaRow;

function mockPrisma(rows: PrismaRow[]) {
  const calls: Array<Record<string, unknown>> = [];
  return {
    prisma: {
      serviceCatalogItem: {
        findMany: vi.fn(async (args: { where: Record<string, unknown> }) => {
          calls.push(args.where);
          return rows.filter(
            (r) =>
              r.active === true &&
              (args.where["tier"] === undefined || r.tier === args.where["tier"])
          );
        }),
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
          rows.find((r) => r.id === where.id) ?? null
        ),
      },
      addOn: {
        findMany: vi.fn(async (args: { where: { id?: { in: string[] }; active?: boolean } }) => {
          calls.push(args.where);
          if (args.where.id) return ADD_ON_ROWS.filter((a) => args.where.id!.in.includes(a.id));
          return ADD_ON_ROWS.filter((a) => a.active === args.where.active);
        }),
      },
    } as unknown as PrismaClient,
    calls,
  };
}

const ADD_ON_ROWS = [
  {
    id: "ao_engine",
    name: "Engine bay clean",
    description: "",
    pricePaise: 40_000,
    active: true,
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
  },
  {
    id: "ao_pet",
    name: "Pet-hair removal",
    description: "",
    pricePaise: 30_000,
    active: true,
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
  },
];

describe("createPrismaCatalogRepo", () => {
  it("flattens the segment price columns into basePriceBySegment", async () => {
    const { prisma } = mockPrisma([row()]);
    const [item] = await createPrismaCatalogRepo(prisma).listActive();
    expect(item?.basePriceBySegment).toEqual({
      HATCHBACK: 250_000,
      SEDAN: 300_000,
      SUV: 380_000,
      LUXURY: 500_000,
    });
    expect(item?.createdAt).toBe("2026-08-01T00:00:00.000Z");
  });

  it("always queries active:true and passes a tier filter through", async () => {
    const { prisma, calls } = mockPrisma([
      row({ id: "a", tier: "CERAMIC_COATING" }),
      row({ id: "b", tier: "EXPRESS_WASH" }),
    ]);
    const repo = createPrismaCatalogRepo(prisma);
    expect((await repo.listActive()).map((i) => i.id).sort()).toEqual(["a", "b"]);
    expect((await repo.listActive({ tier: "CERAMIC_COATING" })).map((i) => i.id)).toEqual(["a"]);
    expect(calls[0]).toMatchObject({ active: true });
    expect(calls[1]).toMatchObject({ active: true, tier: "CERAMIC_COATING" });
  });

  it("getById returns null for a missing id", async () => {
    const { prisma } = mockPrisma([row({ id: "a" })]);
    expect(await createPrismaCatalogRepo(prisma).getById("nope")).toBeNull();
  });

  it("addOnsByIds returns the mapped add-ons (empty in → empty out, no query)", async () => {
    const { prisma } = mockPrisma([]);
    const repo = createPrismaCatalogRepo(prisma);
    expect(await repo.addOnsByIds([])).toEqual([]);
    const got = await repo.addOnsByIds(["ao_engine", "ao_missing"]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ id: "ao_engine", pricePaise: 40_000 });
    expect(got[0]?.createdAt).toBe("2026-08-01T00:00:00.000Z");
  });

  it("listActiveAddOns queries active:true and maps every row", async () => {
    const { prisma } = mockPrisma([]);
    const got = await createPrismaCatalogRepo(prisma).listActiveAddOns();
    expect(got.map((a) => a.id).sort()).toEqual(["ao_engine", "ao_pet"]);
  });
});
