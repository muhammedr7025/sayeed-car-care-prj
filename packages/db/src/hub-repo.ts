import type { HubRepo } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `HubRepo` backed by the `Hub` table (WKR-1 geofenced check-in). */
export function createPrismaHubRepo(prisma: PrismaClient): HubRepo {
  return {
    async getById(id) {
      const row = await prisma.hub.findUnique({ where: { id }, select: { id: true, lat: true, lng: true } });
      return row ? { id: row.id, geo: { lat: row.lat, lng: row.lng } } : null;
    },
    async create({ name, managerId, geo }) {
      const row = await prisma.hub.create({ data: { name, managerId, lat: geo.lat, lng: geo.lng } });
      return { id: row.id, name: row.name, managerId: row.managerId, geo: { lat: row.lat, lng: row.lng } };
    },
    async setManager(hubId, managerId) {
      const row = await prisma.hub.update({ where: { id: hubId }, data: { managerId } });
      return { id: row.id, name: row.name, managerId: row.managerId, geo: { lat: row.lat, lng: row.lng } };
    },
  };
}
