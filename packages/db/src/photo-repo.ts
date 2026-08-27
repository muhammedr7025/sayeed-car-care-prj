import type { PhotoRepo, PhotoAsset } from "@sayyed/types";
import type { PrismaClient, PhotoAsset as PrismaPhotoAsset } from "@prisma/client";
import { Prisma } from "@prisma/client";

function fromRow(row: PrismaPhotoAsset): PhotoAsset {
  return {
    id: row.id,
    jobId: row.jobId,
    kind: row.kind,
    angle: row.angle,
    storageKey: row.storageKey,
    sha256: row.sha256,
    capturedAt: row.capturedAt.toISOString(),
    ...(row.uploadedAt ? { uploadedAt: row.uploadedAt.toISOString() } : {}),
  };
}

/** `PhotoRepo` backed by the `PhotoAsset` table (PRD §9.2, §9.4; JOB-3). The
 *  `@@unique([jobId, sha256])` constraint is the actual idempotency
 *  guarantee — a retried upload's `create` throws Prisma's P2002, which we
 *  catch and resolve to the existing row instead of erroring. */
export function createPrismaPhotoRepo(prisma: PrismaClient): PhotoRepo {
  return {
    async addPhoto(input) {
      try {
        return fromRow(
          await prisma.photoAsset.create({
            data: {
              jobId: input.jobId,
              kind: input.kind,
              angle: input.angle,
              storageKey: input.storageKey,
              sha256: input.sha256,
              capturedAt: new Date(input.capturedAt),
            },
          })
        );
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          const existing = await prisma.photoAsset.findUniqueOrThrow({
            where: { jobId_sha256: { jobId: input.jobId, sha256: input.sha256 } },
          });
          return fromRow(existing);
        }
        throw err;
      }
    },
    async capturedAngles(jobId, kind) {
      const rows = await prisma.photoAsset.findMany({
        where: { jobId, kind },
        select: { angle: true },
        distinct: ["angle"],
      });
      return rows.map((r) => r.angle);
    },
    async listByJob(jobId, kind) {
      const rows = await prisma.photoAsset.findMany({
        where: { jobId, kind },
        orderBy: { capturedAt: "asc" },
      });
      return rows.map(fromRow);
    },
  };
}
