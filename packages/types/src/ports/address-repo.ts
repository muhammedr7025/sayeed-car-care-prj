/** Minimal address resolution for the booking flow (PRD §8.2). */
export interface AddressResolution {
  id: string;
  /** Null until the address has been geocoded to a serviceable zone. */
  zoneId: string | null;
}

export interface AddressRepo {
  getOwned(id: string, ownerId: string): Promise<AddressResolution | null>;
}
