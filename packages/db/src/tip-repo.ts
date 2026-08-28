import type { TipRepo, Tip } from "@sayyed/types";
import type { PrismaClient, Tip as PrismaTip } from "@prisma/client";

function fromRow(row: PrismaTip): Tip {
  return {
    id: row.id,
    bookingId: row.bookingId,
    amountPaise: row.amountPaise,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `TipRepo` backed by the `Tip` table (TIP-1). One row per booking. */
export function createPrismaTipRepo(prisma: PrismaClient): TipRepo {
  return {
    async getByBookingId(bookingId) {
      const row = await prisma.tip.findUnique({ where: { bookingId } });
      return row ? fromRow(row) : null;
    },
    async record({ bookingId, amountPaise }) {
      return fromRow(await prisma.tip.create({ data: { bookingId, amountPaise } }));
    },
  };
}
