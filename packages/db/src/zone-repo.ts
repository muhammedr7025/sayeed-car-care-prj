import type { ZoneRepo, ZoneRecord, GeoPoint } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `ZoneRepo` backed by the `Zone` table's `geofence` JSON column (PRD §8.2, §11.2). */
export function createPrismaZoneRepo(prisma: PrismaClient): ZoneRepo {
  return {
    async list(): Promise<ZoneRecord[]> {
      const rows = await prisma.zone.findMany({ select: { id: true, active: true, geofence: true, hubId: true } });
      return rows.map((row) => ({
        id: row.id,
        active: row.active,
        geofence: row.geofence as GeoPoint[],
        hubId: row.hubId,
      }));
    },
    async create(input) {
      const row = await prisma.zone.create({
        data: {
          name: input.name,
          hubId: input.hubId,
          geofence: input.geofence as unknown as object,
          ...(input.workerCapacity != null ? { workerCapacity: input.workerCapacity } : {}),
          ...(input.schedulingConfig != null ? { schedulingConfig: input.schedulingConfig as object } : {}),
        },
      });
      return { id: row.id, active: row.active, geofence: input.geofence, name: row.name, hubId: row.hubId };
    },
  };
}
