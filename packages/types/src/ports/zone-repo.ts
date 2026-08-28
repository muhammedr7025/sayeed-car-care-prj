import type { GeoPoint } from "../primitives";

/** A serviceable zone's geofence, for resolving an address to a zone (PRD §8.2). */
export interface ZoneRecord {
  id: string;
  active: boolean;
  geofence: GeoPoint[];
}

export interface NewZone {
  name: string;
  hubId: string;
  geofence: GeoPoint[];
  workerCapacity?: number;
}

export interface ZoneRepo {
  list(): Promise<ZoneRecord[]>;
  /** Config-driven zone creation (ADM-4) — a new city needs no code deploy. */
  create(input: NewZone): Promise<ZoneRecord & { name: string; hubId: string }>;
}
