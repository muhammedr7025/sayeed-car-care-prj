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

/** Read port for the admin revenue dashboard (ADM-5). Counts only
 *  revenue-recognised bookings (CONFIRMED / WORKER_ASSIGNED / IN_SERVICE /
 *  COMPLETED) whose `createdAt` falls in `[fromIso, toIso)`. */
export interface AdminReportsRepo {
  revenueSummary(params: { fromIso: string; toIso: string }): Promise<RevenueSummary>;
}
