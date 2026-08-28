import type { ConsumableItem } from "../domain";

export interface InventoryStockLevel {
  hubId: string;
  item: ConsumableItem;
  quantityOnHand: number;
}

/** A decrement that would take a *tracked* (hub, item) below zero (INV2-2). */
export class InsufficientStockError extends Error {
  constructor(
    public readonly hubId: string,
    public readonly item: ConsumableItem,
    public readonly available: number,
    public readonly requested: number,
  ) {
    super(`insufficient stock of ${item} at hub ${hubId}: requested ${requested}, available ${available}`);
    this.name = "InsufficientStockError";
  }
}

/**
 * Per-hub stock levels (INV2-1). A (hub, item) pair with no row is
 * *untracked* — `decrement` is a no-op for it, so logging usage against a
 * hub nobody has ever stocked stays unconstrained until a manager/admin
 * restocks it for the first time (the opt-in moment tracking begins).
 */
export interface InventoryRepo {
  levelFor(hubId: string, item: ConsumableItem): Promise<number | null>;
  levelsForHub(hubId: string): Promise<InventoryStockLevel[]>;
  /** No-op (returns `null`) if untracked. Throws `InsufficientStockError` if
   *  tracked and `quantity` exceeds the current level. */
  decrement(hubId: string, item: ConsumableItem, quantity: number): Promise<InventoryStockLevel | null>;
  /** Creates the row at `quantity` if this is the first restock, otherwise
   *  adds to the existing level. */
  restock(hubId: string, item: ConsumableItem, quantity: number): Promise<InventoryStockLevel>;
}
