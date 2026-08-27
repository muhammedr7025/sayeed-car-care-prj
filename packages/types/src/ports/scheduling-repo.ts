/** Read port for slot-availability queries (PRD §8.3, §10.2). */
export interface SchedulingRepo {
  isZoneActive(zoneId: string): Promise<boolean>;
  /** Worker slots the zone can run concurrently in one time window. */
  zoneCapacity(zoneId: string): Promise<number>;
  /** Bookings in the zone whose slot overlaps [`startsAtIso`, `endsAtIso`). */
  overlappingAssignments(zoneId: string, startsAtIso: string, endsAtIso: string): Promise<number>;
}
