import type { ReviewRepo, Review, ReviewTag, WorkerRatingSummary } from "@sayyed/types";
import type { PrismaClient, Review as PrismaReview } from "@prisma/client";

function fromRow(row: PrismaReview): Review {
  return {
    id: row.id,
    bookingId: row.bookingId,
    workerId: row.workerId,
    customerId: row.customerId,
    rating: row.rating,
    tags: row.tags as ReviewTag[],
    ...(row.comment != null ? { comment: row.comment } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

/** `ReviewRepo` backed by the `Review` table (RATE-1). */
export function createPrismaReviewRepo(prisma: PrismaClient): ReviewRepo {
  return {
    async getByBooking(bookingId) {
      const row = await prisma.review.findUnique({ where: { bookingId } });
      return row ? fromRow(row) : null;
    },
    async create(input) {
      return fromRow(
        await prisma.review.create({
          data: {
            bookingId: input.bookingId,
            workerId: input.workerId,
            customerId: input.customerId,
            rating: input.rating,
            tags: input.tags,
            comment: input.comment ?? null,
          },
        })
      );
    },
    async workerSummary(workerId): Promise<WorkerRatingSummary> {
      const rows = await prisma.review.findMany({ where: { workerId }, select: { rating: true, tags: true } });
      const tagCounts: Record<string, number> = {};
      for (const r of rows) for (const t of r.tags) tagCounts[t] = (tagCounts[t] ?? 0) + 1;
      return {
        workerId,
        reviewCount: rows.length,
        averageRating: rows.length ? rows.reduce((s, r) => s + r.rating, 0) / rows.length : 0,
        tagCounts,
      };
    },
  };
}
