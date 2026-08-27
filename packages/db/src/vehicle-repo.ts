import type { NewVehicle, Vehicle, VehicleRepo } from "@sayyed/types";
import type { PrismaClient, Vehicle as PrismaVehicle } from "@prisma/client";

function fromRow(row: PrismaVehicle): Vehicle {
  return {
    id: row.id,
    ownerId: row.ownerId,
    segment: row.segment,
    make: row.make,
    model: row.model,
    variant: row.variant ?? undefined,
    year: row.year ?? undefined,
    plate: row.plate ?? undefined,
    fuelType: row.fuelType ?? undefined,
    photoStorageKeys: row.photoStorageKeys,
    conditionNotes: row.conditionNotes ?? undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

function toCreateData(vehicle: NewVehicle) {
  return {
    ownerId: vehicle.ownerId,
    segment: vehicle.segment,
    make: vehicle.make,
    model: vehicle.model,
    variant: vehicle.variant ?? null,
    year: vehicle.year ?? null,
    plate: vehicle.plate ?? null,
    fuelType: vehicle.fuelType ?? null,
    photoStorageKeys: vehicle.photoStorageKeys,
    conditionNotes: vehicle.conditionNotes ?? null,
  };
}

/** `VehicleRepo` backed by the `Vehicle` table (PRD §8.1). */
export function createPrismaVehicleRepo(prisma: PrismaClient): VehicleRepo {
  return {
    async listByOwner(ownerId) {
      const rows = await prisma.vehicle.findMany({
        where: { ownerId },
        orderBy: { createdAt: "asc" },
      });
      return rows.map(fromRow);
    },
    async getById(id) {
      const row = await prisma.vehicle.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async create(vehicle) {
      return fromRow(await prisma.vehicle.create({ data: toCreateData(vehicle) }));
    },
    async deleteOwned(id, ownerId) {
      const { count } = await prisma.vehicle.deleteMany({ where: { id, ownerId } });
      return count > 0;
    },
    async addPhoto(id, storageKey) {
      // Prisma's array `push` is an atomic append at the DB level — no
      // read-modify-write race between two concurrent uploads.
      const row = await prisma.vehicle.update({
        where: { id },
        data: { photoStorageKeys: { push: storageKey } },
      });
      return fromRow(row);
    },
  };
}
