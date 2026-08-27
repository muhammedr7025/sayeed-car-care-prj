import { z } from "zod";
import { IdSchema, IsoDateTimeSchema, GeoPointSchema } from "../primitives";

/** PRD §9.1 `Shift/Attendance` (WKR-1) — daily check-in/check-out, both
 *  geofenced against the worker's assigned hub via `@sayyed/geo`'s
 *  `isWithin`. The selfie is a storage key, not the image itself (mirrors
 *  `Vehicle.photoStorageKeys` — the actual upload is `INF-7`). A shift is
 *  "open" while `checkedOutAt` is unset. */
export const ShiftCheckInSchema = z.object({
  id: IdSchema,
  workerId: IdSchema,
  hubId: IdSchema,
  checkedInAt: IsoDateTimeSchema,
  checkedOutAt: IsoDateTimeSchema.optional(),
  geo: GeoPointSchema,
  selfieStorageKey: z.string().min(1),
  createdAt: IsoDateTimeSchema,
});
export type ShiftCheckIn = z.infer<typeof ShiftCheckInSchema>;
