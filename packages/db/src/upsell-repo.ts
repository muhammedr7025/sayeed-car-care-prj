import type { UpsellRepo, UpsellItem } from "@sayyed/types";
import type { PrismaClient, UpsellItem as PrismaUpsellItem } from "@prisma/client";

function fromRow(row: PrismaUpsellItem): UpsellItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    minPricePaise: row.minPricePaise,
    maxPricePaise: row.maxPricePaise,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `UpsellRepo` backed by the `UpsellItem` table (ADM-3). */
export function createPrismaUpsellRepo(prisma: PrismaClient): UpsellRepo {
  return {
    async listActive() {
      const rows = await prisma.upsellItem.findMany({ where: { active: true }, orderBy: { name: "asc" } });
      return rows.map(fromRow);
    },
    async listAll() {
      const rows = await prisma.upsellItem.findMany({ orderBy: { name: "asc" } });
      return rows.map(fromRow);
    },
    async getById(id) {
      const row = await prisma.upsellItem.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async create(item) {
      return fromRow(await prisma.upsellItem.create({ data: item }));
    },
    async update(id, patch) {
      return fromRow(await prisma.upsellItem.update({ where: { id }, data: patch }));
    },
  };
}
