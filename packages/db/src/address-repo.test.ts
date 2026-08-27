import { describe, it, expect, vi } from "vitest";
import type { PrismaClient, Address as PrismaAddress } from "@prisma/client";
import { createPrismaAddressRepo } from "./address-repo";

function mockPrisma(rows: Array<{ id: string; ownerId: string; zoneId: string | null }>) {
  const seen: Array<Record<string, unknown>> = [];
  const createData: Array<Record<string, unknown>> = [];
  const prisma = {
    address: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; ownerId: string } }) => {
        seen.push(where);
        return rows.find((r) => r.id === where.id && r.ownerId === where.ownerId) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        createData.push(data);
        return {
          id: "addr_new",
          createdAt: new Date("2026-08-01T00:00:00.000Z"),
          societyId: null,
          towerOrBlock: null,
          flatOrUnit: null,
          parkingSlot: null,
          ...data,
        } as PrismaAddress;
      }),
    },
  } as unknown as PrismaClient;
  return { prisma, seen, createData };
}

describe("createPrismaAddressRepo", () => {
  it("returns { id, zoneId } for the owner's address", async () => {
    const { prisma, seen } = mockPrisma([{ id: "a1", ownerId: "u1", zoneId: "z1" }]);
    expect(await createPrismaAddressRepo(prisma).getOwned("a1", "u1")).toEqual({ id: "a1", zoneId: "z1" });
    expect(seen[0]).toEqual({ id: "a1", ownerId: "u1" });
  });

  it("returns null when the address is not owned by the caller", async () => {
    const { prisma } = mockPrisma([{ id: "a1", ownerId: "u1", zoneId: "z1" }]);
    expect(await createPrismaAddressRepo(prisma).getOwned("a1", "u2")).toBeNull();
  });

  it("passes through a null zoneId (not yet geocoded)", async () => {
    const { prisma } = mockPrisma([{ id: "a1", ownerId: "u1", zoneId: null }]);
    expect(await createPrismaAddressRepo(prisma).getOwned("a1", "u1")).toEqual({ id: "a1", zoneId: null });
  });

  it("create() flattens geo into lat/lng and maps the row back", async () => {
    const { prisma, createData } = mockPrisma([]);
    const created = await createPrismaAddressRepo(prisma).create({
      ownerId: "u1",
      line: "Prestige Lakeside",
      pincode: "560087",
      geo: { lat: 12.95, lng: 77.75 },
      zoneId: "z1",
    });
    expect(createData[0]).toMatchObject({ lat: 12.95, lng: 77.75, zoneId: "z1" });
    expect(created.geo).toEqual({ lat: 12.95, lng: 77.75 });
    expect(created.towerOrBlock).toBeUndefined();
  });

  it("listByOwner returns the owner's addresses, most recent first", async () => {
    const createdAt = new Date("2026-08-01T00:00:00.000Z");
    const rows: PrismaAddress[] = [
      {
        id: "a1",
        ownerId: "u1",
        line: "Prestige Lakeside",
        pincode: "560087",
        lat: 12.95,
        lng: 77.75,
        zoneId: "z1",
        societyId: null,
        towerOrBlock: null,
        flatOrUnit: null,
        parkingSlot: null,
        createdAt,
      },
    ];
    let seenWhere: unknown;
    let seenOrderBy: unknown;
    const prisma = {
      address: {
        findMany: vi.fn(async ({ where, orderBy }: { where: unknown; orderBy: unknown }) => {
          seenWhere = where;
          seenOrderBy = orderBy;
          return rows;
        }),
      },
    } as unknown as PrismaClient;

    const found = await createPrismaAddressRepo(prisma).listByOwner("u1");

    expect(found).toEqual([
      {
        id: "a1",
        ownerId: "u1",
        line: "Prestige Lakeside",
        pincode: "560087",
        geo: { lat: 12.95, lng: 77.75 },
        zoneId: "z1",
        createdAt: createdAt.toISOString(),
      },
    ]);
    expect(seenWhere).toEqual({ ownerId: "u1" });
    expect(seenOrderBy).toEqual({ createdAt: "desc" });
  });
});
