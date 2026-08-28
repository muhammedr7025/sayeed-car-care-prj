import type { GeoPoint } from "../primitives";
import type { ShiftCheckIn } from "../entities/shift";

export interface NewShiftCheckIn {
  workerId: string;
  hubId: string;
  geo: GeoPoint;
  selfieStorageKey: string;
}

export interface ShiftRepo {
  checkIn(input: NewShiftCheckIn): Promise<ShiftCheckIn>;
  /** The worker's currently open (checked-in, not yet checked-out) shift, if any. */
  findOpenShift(workerId: string): Promise<ShiftCheckIn | null>;
  checkOut(shiftId: string, checkedOutAtIso: string): Promise<ShiftCheckIn>;
  /** Distinct worker ids that have ever had a shift at `hubId` — the roster a
   *  manager can dispatch from (MGR-2). */
  workerIdsForHub(hubId: string): Promise<string[]>;
}
