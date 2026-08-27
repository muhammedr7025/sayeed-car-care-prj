import type { HubRepo } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `HubRepo` backed by the `Hub` table (WKR-1 geofenced check-in). */
export function createPrismaHubRepo(prisma: PrismaClient): HubRepo {
  return {
    async getById(id) {
      const row = await prisma.hub.findUnique({ where: { id }, select: { id: true, lat: true, lng: true } });
      return row ? { id: row.id, geo: { lat: row.lat, lng: row.lng } } : null;
    },
  };
}
