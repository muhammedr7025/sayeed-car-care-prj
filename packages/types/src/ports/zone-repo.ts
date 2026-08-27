import type { GeoPoint } from "../primitives";

/** A serviceable zone's geofence, for resolving an address to a zone (PRD §8.2). */
export interface ZoneRecord {
  id: string;
  active: boolean;
  geofence: GeoPoint[];
}

export interface ZoneRepo {
  list(): Promise<ZoneRecord[]>;
}
