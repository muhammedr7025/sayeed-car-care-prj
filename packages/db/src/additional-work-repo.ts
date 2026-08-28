import type { AdditionalWorkRepo, AdditionalWorkRequest } from "@sayyed/types";
import type { PrismaClient, AdditionalWorkRequest as PrismaRow } from "@prisma/client";

function fromRow(row: PrismaRow): AdditionalWorkRequest {
  return {
    id: row.id,
    jobId: row.jobId,
    ...(row.catalogItemId != null ? { catalogItemId: row.catalogItemId } : {}),
    ...(row.upsellItemId != null ? { upsellItemId: row.upsellItemId } : {}),
    ...(row.customDescription != null ? { customDescription: row.customDescription } : {}),
    quotedPricePaise: row.quotedPricePaise,
    photoIds: row.photoIds,
    status: row.status,
    requiresManagerApproval: row.requiresManagerApproval,
    ...(row.managerApprovedById != null ? { managerApprovedById: row.managerApprovedById } : {}),
    ...(row.customerRespondedAt != null ? { customerRespondedAt: row.customerRespondedAt.toISOString() } : {}),
    expiresAt: row.expiresAt.toISOString(),
  };
}

/** `AdditionalWorkRepo` backed by the `AdditionalWorkRequest` table (AWR-1). */
export function createPrismaAdditionalWorkRepo(prisma: PrismaClient): AdditionalWorkRepo {
  return {
    async raise(input) {
      return fromRow(
        await prisma.additionalWorkRequest.create({
          data: {
            jobId: input.jobId,
            catalogItemId: input.catalogItemId ?? null,
            upsellItemId: input.upsellItemId ?? null,
            customDescription: input.customDescription ?? null,
            quotedPricePaise: input.quotedPricePaise,
            photoIds: input.photoIds ?? [],
            status: "PENDING",
            requiresManagerApproval: input.requiresManagerApproval,
            expiresAt: new Date(input.expiresAt),
          },
        })
      );
    },
    async getById(id) {
      const row = await prisma.additionalWorkRequest.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async listForJob(jobId) {
      const rows = await prisma.additionalWorkRequest.findMany({ where: { jobId }, orderBy: { createdAt: "asc" } });
      return rows.map(fromRow);
    },
    async setStatus(id, status, patch) {
      return fromRow(
        await prisma.additionalWorkRequest.update({
          where: { id },
          data: {
            status,
            ...(patch?.customerRespondedAt ? { customerRespondedAt: new Date(patch.customerRespondedAt) } : {}),
          },
        })
      );
    },
    async setManagerApproved(id, managerId) {
      return fromRow(
        await prisma.additionalWorkRequest.update({ where: { id }, data: { managerApprovedById: managerId } })
      );
    },
    async expireStale(nowIso) {
      const { count } = await prisma.additionalWorkRequest.updateMany({
        where: { status: "PENDING", expiresAt: { lte: new Date(nowIso) } },
        data: { status: "EXPIRED" },
      });
      return count;
    },
  };
}
