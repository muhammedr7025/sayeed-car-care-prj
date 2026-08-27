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
}
