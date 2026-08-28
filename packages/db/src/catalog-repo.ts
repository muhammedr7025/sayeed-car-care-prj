import type { CatalogRepo, ServiceCatalogItem, AddOn, ServicePatch, AddOnPatch } from "@sayyed/types";
import type {
  PrismaClient,
  ServiceCatalogItem as PrismaServiceCatalogItem,
  AddOn as PrismaAddOn,
} from "@prisma/client";

function addOnFromRow(row: PrismaAddOn): AddOn {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    pricePaise: row.pricePaise,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}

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

/** Maps the segment price map + scalar fields onto the flat DB columns. */
function toServiceData(patch: ServicePatch) {
  const { basePriceBySegment, ...rest } = patch;
  return {
    ...rest,
    ...(basePriceBySegment
      ? {
          basePriceHatchbackPaise: basePriceBySegment.HATCHBACK,
          basePriceSedanPaise: basePriceBySegment.SEDAN,
          basePriceSuvPaise: basePriceBySegment.SUV,
          basePriceLuxuryPaise: basePriceBySegment.LUXURY,
        }
      : {}),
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
    async addOnsByIds(ids) {
      if (ids.length === 0) return [];
      const rows = await prisma.addOn.findMany({ where: { id: { in: [...ids] } } });
      return rows.map(addOnFromRow);
    },
    async listActiveAddOns() {
      const rows = await prisma.addOn.findMany({ where: { active: true }, orderBy: { name: "asc" } });
      return rows.map(addOnFromRow);
    },
    async listAllServices() {
      const rows = await prisma.serviceCatalogItem.findMany({ orderBy: { name: "asc" } });
      return rows.map(fromRow);
    },
    async createService(input) {
      return fromRow(await prisma.serviceCatalogItem.create({ data: toServiceData(input) as never }));
    },
    async updateService(id, patch) {
      return fromRow(await prisma.serviceCatalogItem.update({ where: { id }, data: toServiceData(patch) }));
    },
    async listAllAddOns() {
      const rows = await prisma.addOn.findMany({ orderBy: { name: "asc" } });
      return rows.map(addOnFromRow);
    },
    async createAddOn(input) {
      return addOnFromRow(await prisma.addOn.create({ data: input }));
    },
    async updateAddOn(id, patch: AddOnPatch) {
      return addOnFromRow(await prisma.addOn.update({ where: { id }, data: patch }));
    },
  };
}
