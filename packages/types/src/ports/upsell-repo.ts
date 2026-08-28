import type { UpsellItem, NewUpsellItem } from "../entities/catalog";

export type UpsellItemPatch = Partial<Omit<UpsellItem, "id" | "createdAt">>;

/** Admin CRUD for the upsell catalog (ADM-3) — what a worker may pitch
 *  mid-job, each with a price band `additionalWork.raise` enforces. */
export interface UpsellRepo {
  /** Active items only — what `additionalWork.raise` offers a worker. */
  listActive(): Promise<UpsellItem[]>;
  /** Every item, active or retired — the admin catalog view. */
  listAll(): Promise<UpsellItem[]>;
  getById(id: string): Promise<UpsellItem | null>;
  create(item: NewUpsellItem): Promise<UpsellItem>;
  update(id: string, patch: UpsellItemPatch): Promise<UpsellItem>;
}
