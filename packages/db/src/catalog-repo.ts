import type { CatalogRepo, ServiceCatalogItem } from "@sayyed/types";
import type { PrismaClient, ServiceCatalogItem as PrismaServiceCatalogItem } from "@prisma/client";

function fromRow(row: PrismaServiceCatalogItem): ServiceCatalogItem {
  return {
    id: row.id,
    name: row.name,
    tier: row.tier,
    description: row.description,
    durationMinutes: row.durationMinutes,
    inclusions: row.inclusions,
    samplePhotoStorageKeys: row.samplePhotoStorageKeys,
    basePriceBySegment: {
      HATCHBACK: row.basePriceHatchbackPaise,
      SEDAN: row.basePriceSedanPaise,
      SUV: row.basePriceSuvPaise,
      LUXURY: row.basePriceLuxuryPaise,
    },
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `CatalogRepo` backed by the `ServiceCatalogItem` table (PRD §8.3). */
export function createPrismaCatalogRepo(prisma: PrismaClient): CatalogRepo {
  return {
    async listActive(filter) {
      const rows = await prisma.serviceCatalogItem.findMany({
        where: { active: true, ...(filter?.tier ? { tier: filter.tier } : {}) },
        orderBy: { name: "asc" },
      });
      return rows.map(fromRow);
    },
    async getById(id) {
      const row = await prisma.serviceCatalogItem.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
  };
}
