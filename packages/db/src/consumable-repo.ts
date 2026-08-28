import type { ConsumableRepo, ConsumableUsageEntry, ConsumableItem, RestockAlert } from "@sayyed/types";
import { RESTOCK_THRESHOLDS } from "@sayyed/types";
import type { PrismaClient, ConsumableUsage as PrismaConsumableUsage } from "@prisma/client";

function fromRow(row: PrismaConsumableUsage): ConsumableUsageEntry {
  return {
    id: row.id,
    jobId: row.jobId,
    item: row.item as ConsumableItem,
    quantity: row.quantity,
    loggedAt: row.loggedAt.toISOString(),
  };
}

/** `ConsumableRepo` backed by the `ConsumableUsage` table (WKR-2). The zone
 *  filter in `usageSummaryForZone` is a live join through Job -> Booking ->
 *  Address.zoneId — there is no denormalized zone column to drift. */
export function createPrismaConsumableRepo(prisma: PrismaClient): ConsumableRepo {
  return {
    async logUsage({ jobId, item, quantity }) {
      return fromRow(await prisma.consumableUsage.create({ data: { jobId, item, quantity } }));
    },
    async forJob(jobId) {
      const rows = await prisma.consumableUsage.findMany({ where: { jobId }, orderBy: { loggedAt: "desc" } });
      return rows.map(fromRow);
    },
    async usageSummaryForZone({ zoneId, fromIso, toIso }) {
      const rows = await prisma.consumableUsage.findMany({
        where: {
          loggedAt: { gte: new Date(fromIso), lt: new Date(toIso) },
          job: { booking: { address: { zoneId } } },
        },
        select: { item: true, quantity: true },
      });
      const totals = new Map<ConsumableItem, number>();
      for (const row of rows) {
        const item = row.item as ConsumableItem;
        totals.set(item, (totals.get(item) ?? 0) + row.quantity);
      }
      const alerts: RestockAlert[] = [...totals.entries()].map(([item, totalQuantity]) => ({
        item,
        totalQuantity,
        restockNeeded: totalQuantity >= RESTOCK_THRESHOLDS[item],
      }));
      return alerts.sort((a, b) => b.totalQuantity - a.totalQuantity);
    },
    async usageByWorkerForZone({ zoneId, item, fromIso, toIso }) {
      const rows = await prisma.consumableUsage.findMany({
        where: {
          item,
          loggedAt: { gte: new Date(fromIso), lt: new Date(toIso) },
          job: { booking: { address: { zoneId } } },
        },
        select: { jobId: true, quantity: true, job: { select: { workerId: true } } },
      });

      const byWorker = new Map<string, { totalQuantity: number; jobIds: Set<string> }>();
      for (const row of rows) {
        const workerId = row.job.workerId;
        if (!workerId) continue;
        const acc = byWorker.get(workerId) ?? { totalQuantity: 0, jobIds: new Set<string>() };
        acc.totalQuantity += row.quantity;
        acc.jobIds.add(row.jobId);
        byWorker.set(workerId, acc);
      }
      return [...byWorker.entries()].map(([workerId, v]) => ({
        workerId,
        totalQuantity: v.totalQuantity,
        jobCount: v.jobIds.size,
      }));
    },
  };
}
