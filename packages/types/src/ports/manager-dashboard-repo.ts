/**
 * A zone's operational snapshot for a manager (MGR-1; PRD §10.6). `manager`
 * is scoped to `zoneIds` — `assertZoneAccess` rejects a cross-zone request
 * before this is ever queried.
 */
export interface ZoneDashboardSnapshot {
  bookingsToday: number;
  jobsInProgress: number;
  completedToday: number;
  pendingToday: number;
  /** Bookings whose worker either arrived, or still hasn't, more than the
   *  SLA grace period after the slot start. */
  slaBreaches: number;
  /**
   * Always `0` today — there is no complaint/rating model yet (that's
   * `RATE-1`/`AWR-1`'s job). The field is real and part of the response
   * shape now so the dashboard UI doesn't need a breaking change once a
   * real source exists; only this repo's implementation changes then.
   */
  openEscalations: number;
}

export interface GetZoneDashboardParams {
  zoneId: string;
  rangeStartIso: string;
  rangeEndIso: string;
  nowIso: string;
  slaGraceMinutes: number;
}

export interface ManagerDashboardRepo {
  getZoneDashboard(params: GetZoneDashboardParams): Promise<ZoneDashboardSnapshot>;
}
