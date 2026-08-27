import { describe, it, expect, vi } from "vitest";
import type { PrismaClient, Vehicle as PrismaVehicle } from "@prisma/client";
import { createPrismaVehicleRepo } from "./vehicle-repo";

type CreateData = Omit<PrismaVehicle, "id" | "createdAt">;

function mockPrisma() {
  const rows = new Map<string, PrismaVehicle>();
  let counter = 0;
  return {
    vehicle: {
      findMany: vi.fn(async ({ where }: { where: { ownerId: string } }) =>
        [...rows.values()].filter((r) => r.ownerId === where.ownerId)
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null),
      create: vi.fn(async ({ data }: { data: CreateData }) => {
        counter += 1;
        const row: PrismaVehicle = {
          id: `veh_${counter}`,
          createdAt: new Date("2026-08-01T00:00:00.000Z"),
          ...data,
        };
        rows.set(row.id, row);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: { where: { id: string; ownerId: string } }) => {
        const row = rows.get(where.id);
        if (row && row.ownerId === where.ownerId) {
          rows.delete(where.id);
          return { count: 1 };
        }
        return { count: 0 };
      }),
    },
  } as unknown as PrismaClient;
}

const input = {
  ownerId: "u1",
  segment: "LUXURY" as const,
  make: "BMW",
  model: "X5",
  photoStorageKeys: [],
};

describe("createPrismaVehicleRepo", () => {
  it("create() persists and maps the row back (nulls → undefined, Date → ISO)", async () => {
    const repo = createPrismaVehicleRepo(mockPrisma());
    const created = await repo.create(input);
    expect(created).toEqual({
      id: "veh_1",
      ownerId: "u1",
      segment: "LUXURY",
      make: "BMW",
      model: "X5",
      variant: undefined,
      year: undefined,
      plate: undefined,
      fuelType: undefined,
      photoStorageKeys: [],
      conditionNotes: undefined,
      createdAt: "2026-08-01T00:00:00.000Z",
    });
  });

  it("listByOwner() returns only that owner's rows, mapped", async () => {
    const repo = createPrismaVehicleRepo(mockPrisma());
    await repo.create(input);
    await repo.create({ ...input, ownerId: "u2" });
    const list = await repo.listByOwner("u1");
    expect(list).toHaveLength(1);
    expect(list[0]?.ownerId).toBe("u1");
  });

  it("deleteOwned() is true when owned, false otherwise", async () => {
    const repo = createPrismaVehicleRepo(mockPrisma());
    const created = await repo.create(input);
    expect(await repo.deleteOwned(created.id, "u2")).toBe(false);
    expect(await repo.deleteOwned(created.id, "u1")).toBe(true);
    expect(await repo.deleteOwned(created.id, "u1")).toBe(false);
  });

  it("getById() returns the mapped vehicle or null", async () => {
    const repo = createPrismaVehicleRepo(mockPrisma());
    const created = await repo.create(input);
    expect((await repo.getById(created.id))?.make).toBe("BMW");
    expect(await repo.getById("nope")).toBeNull();
  });
});
