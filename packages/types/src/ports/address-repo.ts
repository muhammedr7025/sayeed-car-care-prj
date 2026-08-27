import type { Address } from "../entities/geo";

/** Minimal address resolution for the booking flow (PRD §8.2). */
export interface AddressResolution {
  id: string;
  /** Null until the address has been geocoded to a serviceable zone. */
  zoneId: string | null;
}

/** An address before the store assigns `id` / `createdAt`. */
export type NewAddress = Omit<Address, "id" | "createdAt">;

export interface AddressRepo {
  create(address: NewAddress): Promise<Address>;
  getOwned(id: string, ownerId: string): Promise<AddressResolution | null>;
  listByOwner(ownerId: string): Promise<Address[]>;
  /** Unscoped zone lookup — for staff procedures (manager dispatch, MGR-2)
   *  that act on a booking they don't own. */
  getZoneId(id: string): Promise<string | null>;
}
