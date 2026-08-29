/** Read port for slot-availability queries (PRD §8.3, §10.2). */
export interface SchedulingRepo {
  isZoneActive(zoneId: string): Promise<boolean>;
  /** Worker slots the zone can run concurrently in one time window. */
  zoneCapacity(zoneId: string): Promise<number>;
  /** Whether this zone offers pay-after-service (PAY-3) — admin-configurable
   *  per zone (ADM-2); defaults to `false`. */
  zonePayAfterEnabled(zoneId: string): Promise<boolean>;
  /** Bookings in the zone whose slot overlaps [`startsAtIso`, `endsAtIso`). */
  overlappingAssignments(zoneId: string, startsAtIso: string, endsAtIso: string): Promise<number>;
  /** A zone's scheduling override, if any (CITY-1/2) — `null` when the zone
   *  has none on file. The shape is `@sayyed/api`'s `SchedulingConfigOverride`,
   *  persisted as loose JSON here (same convention as MKT-2's
   *  `Campaign.segmentFilter`) and cast at the call site. */
  zoneSchedulingConfig(zoneId: string): Promise<Record<string, unknown> | null>;
}
