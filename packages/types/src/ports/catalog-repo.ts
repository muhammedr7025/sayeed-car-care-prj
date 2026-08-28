import type { ServiceCatalogItem, AddOn } from "../entities/catalog";
import type { ServiceTier } from "../domain";

export type NewService = Omit<ServiceCatalogItem, "id" | "createdAt">;
export type NewAddOn = Omit<AddOn, "id" | "createdAt">;
/** Any subset of the mutable service fields (ADM-1). */
export type ServicePatch = Partial<Omit<ServiceCatalogItem, "id" | "createdAt">>;
export type AddOnPatch = Partial<Omit<AddOn, "id" | "createdAt">>;

/** Read + admin-write port for the service catalog (PRD §8.3, §11.1). */
export interface CatalogRepo {
  listActive(filter?: { tier?: ServiceTier }): Promise<ServiceCatalogItem[]>;
  getById(id: string): Promise<ServiceCatalogItem | null>;
  /** Add-ons for the given ids, in any order; unknown ids are simply absent. */
  addOnsByIds(ids: readonly string[]): Promise<AddOn[]>;
  /** Every active add-on, offered regardless of service (PRD §8.3). */
  listActiveAddOns(): Promise<AddOn[]>;

  // --- admin CRUD (ADM-1) ---
  listAllServices(): Promise<ServiceCatalogItem[]>;
  createService(input: NewService): Promise<ServiceCatalogItem>;
  updateService(id: string, patch: ServicePatch): Promise<ServiceCatalogItem>;
  listAllAddOns(): Promise<AddOn[]>;
  createAddOn(input: NewAddOn): Promise<AddOn>;
  updateAddOn(id: string, patch: AddOnPatch): Promise<AddOn>;
}
