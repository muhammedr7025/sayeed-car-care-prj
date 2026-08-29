export interface RevenueBucket {
  key: string;
  totalPaise: number;
  bookingCount: number;
}

export interface RevenueSummary {
  totalPaise: number;
  bookingCount: number;
  byZone: RevenueBucket[];
  byService: RevenueBucket[];
}

export interface DailyBookingCount {
  /** "YYYY-MM-DD" */
  date: string;
  bookingCount: number;
}

/** Read port for the admin revenue dashboard (ADM-5). Counts only
 *  revenue-recognised bookings (CONFIRMED / WORKER_ASSIGNED / IN_SERVICE /
 *  COMPLETED) whose `createdAt` falls in `[fromIso, toIso)`. */
export interface AdminReportsRepo {
  revenueSummary(params: { fromIso: string; toIso: string }): Promise<RevenueSummary>;
  /** Daily booking counts for one zone, bucketed by the booking's *slot*
   *  date (not `createdAt`) — the demand history `forecastDemand` (FCT-1)
   *  averages over. Same revenue-recognised status filter as
   *  `revenueSummary`, so a cancelled/no-show slot never inflates the
   *  forecast. */
  dailyBookingCounts(params: { zoneId: string; fromDate: string; toDate: string }): Promise<DailyBookingCount[]>;
}
