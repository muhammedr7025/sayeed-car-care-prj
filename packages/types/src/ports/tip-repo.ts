import type { Tip } from "../entities/tip";

/** Tip persistence (TIP-1). One row per booking (`bookingId` unique). */
export interface TipRepo {
  getByBookingId(bookingId: string): Promise<Tip | null>;
  record(input: { bookingId: string; amountPaise: number }): Promise<Tip>;
}
