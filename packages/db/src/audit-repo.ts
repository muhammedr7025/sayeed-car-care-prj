import type { AuditRepo, AuditEntry } from "@sayyed/types";
import type { PrismaClient, AuditLog as PrismaAuditLog } from "@prisma/client";

function fromRow(row: PrismaAuditLog): AuditEntry {
  return {
    id: row.id,
    actorId: row.actorId,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    before: row.before ?? null,
    after: row.after ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `AuditRepo` backed by the append-only `AuditLog` table (ADM-2). */
export function createPrismaAuditRepo(prisma: PrismaClient): AuditRepo {
  return {
    async record(entry) {
      const row = await prisma.auditLog.create({
        data: {
          actorId: entry.actorId,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          before: (entry.before ?? null) as never,
          after: (entry.after ?? null) as never,
        },
      });
      return fromRow(row);
    },
    async listRecent(limit) {
      const rows = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: limit });
      return rows.map(fromRow);
    },
  };
}
