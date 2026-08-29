import type { NpsRepo, NpsResponse } from "@sayyed/types";
import type { PrismaClient, NpsResponse as PrismaNpsResponse } from "@prisma/client";

function fromRow(row: PrismaNpsResponse): NpsResponse {
  return {
    id: row.id,
    bookingId: row.bookingId,
    customerId: row.customerId,
    score: row.score,
    ...(row.comment != null ? { comment: row.comment } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

/** `NpsRepo` backed by the `NpsResponse` table (NPS-2). The zone filter in
 *  `scoresInRange` is a live join through `Booking.address.zoneId`, same
 *  convention as `ConsumableRepo.usageSummaryForZone`. */
export function createPrismaNpsRepo(prisma: PrismaClient): NpsRepo {
  return {
    async getByBooking(bookingId) {
      const row = await prisma.npsResponse.findUnique({ where: { bookingId } });
      return row ? fromRow(row) : null;
    },
    async create(input) {
      return fromRow(
        await prisma.npsResponse.create({
          data: {
            bookingId: input.bookingId,
            customerId: input.customerId,
            score: input.score,
            comment: input.comment ?? null,
          },
        })
      );
    },
    async scoresInRange({ zoneId, fromIso, toIso }) {
      const rows = await prisma.npsResponse.findMany({
        where: {
          createdAt: { gte: new Date(fromIso), lt: new Date(toIso) },
          ...(zoneId ? { booking: { address: { zoneId } } } : {}),
        },
        select: { score: true },
      });
      return rows;
    },
  };
}
