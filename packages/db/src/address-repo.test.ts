import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaAddressRepo } from "./address-repo";

function mockPrisma(rows: Array<{ id: string; ownerId: string; zoneId: string | null }>) {
  const seen: Array<Record<string, unknown>> = [];
  const prisma = {
    address: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; ownerId: string } }) => {
        seen.push(where);
        return rows.find((r) => r.id === where.id && r.ownerId === where.ownerId) ?? null;
      }),
    },
  } as unknown as PrismaClient;
  return { prisma, seen };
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
});
