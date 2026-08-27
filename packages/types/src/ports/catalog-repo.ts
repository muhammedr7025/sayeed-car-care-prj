import type { ServiceCatalogItem, AddOn } from "../entities/catalog";
import type { ServiceTier } from "../domain";

/** Read port for the service catalog (PRD §8.3). Admin CRUD is a separate port. */
export interface CatalogRepo {
  listActive(filter?: { tier?: ServiceTier }): Promise<ServiceCatalogItem[]>;
  getById(id: string): Promise<ServiceCatalogItem | null>;
  /** Add-ons for the given ids, in any order; unknown ids are simply absent. */
  addOnsByIds(ids: readonly string[]): Promise<AddOn[]>;
  /** Every active add-on, offered regardless of service (PRD §8.3). */
  listActiveAddOns(): Promise<AddOn[]>;
}
