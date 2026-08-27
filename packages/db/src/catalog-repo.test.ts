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
    } as unknown as PrismaClient,
    calls,
  };
}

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
});
