import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, GeoPointSchema } from "../primitives";

/** PRD §9.1 `Shift/Attendance` (MVP subset: check-in only, no check-out yet;
 *  WKR-1). Geofenced against the worker's assigned hub — `@sayyed/geo`'s
 *  `isWithin`. The selfie is a storage key, not the image itself (mirrors
 *  `Vehicle.photoStorageKeys` — the actual upload is `INF-7`). */
export const ShiftCheckInSchema = z.object({
  id: IdSchema,
  workerId: IdSchema,
  hubId: IdSchema,
  checkedInAt: IsoDateTimeSchema,
  geo: GeoPointSchema,
  selfieStorageKey: z.string().min(1),
  createdAt: IsoDateTimeSchema,
});
export type ShiftCheckIn = z.infer<typeof ShiftCheckInSchema>;
