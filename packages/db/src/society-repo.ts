import type { Society, SocietyRepo } from "@sayyed/types";
import type { PrismaClient, Society as PrismaSociety } from "@prisma/client";

function fromRow(row: PrismaSociety): Society {
  return {
    id: row.id,
    name: row.name,
    zoneId: row.zoneId,
    line: row.line,
    pincode: row.pincode,
    geo: { lat: row.lat, lng: row.lng },
    ...(row.gateContactName != null ? { gateContactName: row.gateContactName } : {}),
    ...(row.gateContactProxyToken != null ? { gateContactProxyToken: row.gateContactProxyToken } : {}),
    ...(row.accessProtocol != null ? { accessProtocol: row.accessProtocol } : {}),
    ...(row.communityDiscountPct != null ? { communityDiscountPct: row.communityDiscountPct } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

/** `SocietyRepo` backed by the `Society` table (PRD §8.2, §10.6, §11.2). */
export function createPrismaSocietyRepo(prisma: PrismaClient): SocietyRepo {
  return {
    async listByZone(zoneId) {
      const rows = await prisma.society.findMany({ where: { zoneId }, orderBy: { name: "asc" } });
      return rows.map(fromRow);
    },
    async search(query) {
      const rows = await prisma.society.findMany({
        where: { name: { contains: query, mode: "insensitive" } },
        orderBy: { name: "asc" },
      });
      return rows.map(fromRow);
    },
    async getById(id) {
      const row = await prisma.society.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async create(input) {
      return fromRow(await prisma.society.create({ data: toCreateData(input) }));
    },
    async createMany(inputs) {
      // createMany doesn't return rows in Postgres; do it transactionally.
      const created = await prisma.$transaction(
        inputs.map((i) => prisma.society.create({ data: toCreateData(i) }))
      );
      return created.map(fromRow);
    },
  };
}

function toCreateData(input: Omit<Society, "id" | "createdAt">) {
  return {
    name: input.name,
    zoneId: input.zoneId,
    line: input.line,
    pincode: input.pincode,
    lat: input.geo.lat,
    lng: input.geo.lng,
    ...(input.gateContactName != null ? { gateContactName: input.gateContactName } : {}),
    ...(input.gateContactProxyToken != null ? { gateContactProxyToken: input.gateContactProxyToken } : {}),
    ...(input.accessProtocol != null ? { accessProtocol: input.accessProtocol } : {}),
    ...(input.communityDiscountPct != null ? { communityDiscountPct: input.communityDiscountPct } : {}),
  };
}
