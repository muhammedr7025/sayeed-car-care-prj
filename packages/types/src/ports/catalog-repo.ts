import type { ServiceCatalogItem } from "../entities/catalog";
import type { ServiceTier } from "../domain";

/** Read port for the service catalog (PRD §8.3). Admin CRUD is a separate port. */
export interface CatalogRepo {
  listActive(filter?: { tier?: ServiceTier }): Promise<ServiceCatalogItem[]>;
  getById(id: string): Promise<ServiceCatalogItem | null>;
}
