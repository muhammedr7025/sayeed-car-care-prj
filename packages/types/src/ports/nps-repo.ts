import type { NpsResponse } from "../entities/nps";

export type NewNpsResponse = Omit<NpsResponse, "id" | "createdAt">;

/** NPS response persistence (NPS-2) — one per booking, mirroring
 *  `ReviewRepo`'s convention. */
export interface NpsRepo {
  getByBooking(bookingId: string): Promise<NpsResponse | null>;
  create(input: NewNpsResponse): Promise<NpsResponse>;
  /** Scores in `[fromIso, toIso)`, optionally scoped to one zone (via the
   *  booking's address) — the feed `admin.npsScore` passes to
   *  `computeNpsScore` (NPS-1/3). */
  scoresInRange(params: { zoneId?: string; fromIso: string; toIso: string }): Promise<{ score: number }[]>;
}
