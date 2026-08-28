import type { QcRepo, QcQueueCard, CoachingNote, QcFlagReason } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** Placeholder read URL (mirrors `@sayyed/api`'s `toPhotoUrl`) — real signed
 *  URLs are the `INF-7` gap. */
function toPhotoUrl(storageKey: string): string {
  return `https://storage.sayyedcarcare.example/${storageKey}`;
}

/** `QcRepo` backed by `Job`/`PhotoAsset`/`ChecklistCompletion` (MGR-3). */
export function createPrismaQcRepo(prisma: PrismaClient): QcRepo {
  return {
    async listFlaggedForZone(zoneId) {
      const rows = await prisma.job.findMany({
        where: { qcFlagged: true, qcReviewedAt: null, booking: { address: { zoneId } } },
        select: {
          id: true,
          bookingId: true,
          workerId: true,
          status: true,
          qcFlagReason: true,
          qcReviewedAt: true,
          photos: { select: { kind: true, storageKey: true } },
          checklistCompletion: { select: { completedAt: true } },
        },
      });
      return rows.map((row): QcQueueCard => {
        const before = row.photos.filter((p) => p.kind === "BEFORE");
        const after = row.photos.filter((p) => p.kind === "AFTER");
        return {
          jobId: row.id,
          bookingId: row.bookingId,
          workerId: row.workerId,
          status: row.status,
          flagReason: (row.qcFlagReason ?? "MANUAL") as QcFlagReason,
          beforePhotoUrls: before.map((p) => toPhotoUrl(p.storageKey)),
          afterPhotoUrls: after.map((p) => toPhotoUrl(p.storageKey)),
          checklistComplete: row.checklistCompletion?.completedAt != null,
          reviewedAt: row.qcReviewedAt ? row.qcReviewedAt.toISOString() : null,
        };
      });
    },
    async flag(jobId, reason) {
      await prisma.job.update({ where: { id: jobId }, data: { qcFlagged: true, qcFlagReason: reason } });
    },
    async markReviewed(jobId, atIso) {
      await prisma.job.update({ where: { id: jobId }, data: { qcReviewedAt: new Date(atIso) } });
    },
    async addCoachingNote(input) {
      const row = await prisma.coachingNote.create({ data: input });
      return { ...row, createdAt: row.createdAt.toISOString() };
    },
    async listCoachingNotes(workerId) {
      const rows = await prisma.coachingNote.findMany({
        where: { workerId },
        orderBy: { createdAt: "desc" },
      });
      return rows.map((r): CoachingNote => ({ ...r, createdAt: r.createdAt.toISOString() }));
    },
  };
}
