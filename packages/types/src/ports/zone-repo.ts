import type { GeoPoint } from "../primitives";

/** A serviceable zone's geofence, for resolving an address to a zone (PRD §8.2). */
export interface ZoneRecord {
  id: string;
  active: boolean;
  geofence: GeoPoint[];
  /** The hub this zone dispatches from (MGR-2 roster). Optional for older
   *  seed data / fixtures that predate hubs. */
  hubId?: string;
}

export interface NewZone {
  name: string;
  hubId: string;
  geofence: GeoPoint[];
  workerCapacity?: number;
  /** A partial scheduling override (CITY-1/3) — `@sayyed/api`'s
   *  `SchedulingConfigOverride`, persisted as loose JSON here (same
   *  convention as MKT-2's `Campaign.segmentFilter`). Omitted entirely
   *  means "use the platform default," not an empty override object. */
  schedulingConfig?: Record<string, unknown>;
}

export interface ZoneRepo {
  list(): Promise<ZoneRecord[]>;
  /** Config-driven zone creation (ADM-4) — a new city needs no code deploy. */
  create(input: NewZone): Promise<ZoneRecord & { name: string; hubId: string }>;
}
