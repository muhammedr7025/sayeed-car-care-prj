import type { HistoryRepo, ServiceHistoryEntry } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `HistoryRepo` backed by `Booking` + `Job` + `Invoice` (HIST-1). */
export function createPrismaHistoryRepo(prisma: PrismaClient): HistoryRepo {
  return {
    async forVehicle(vehicleId) {
      const rows = await prisma.booking.findMany({
        where: { vehicleId, status: "COMPLETED", job: { completedAt: { not: null } } },
        orderBy: { job: { completedAt: "desc" } },
        select: {
          id: true,
          totalPaise: true,
          serviceItemId: true,
          serviceItem: { select: { name: true } },
          job: { select: { completedAt: true } },
          invoice: { select: { number: true } },
        },
      });
      return rows.map(
        (row): ServiceHistoryEntry => ({
          bookingId: row.id,
          serviceItemId: row.serviceItemId,
          serviceName: row.serviceItem.name,
          totalPaise: row.totalPaise,
          completedAtIso: (row.job?.completedAt ?? new Date()).toISOString(),
          invoiceNumber: row.invoice?.number ?? null,
        })
      );
    },
  };
}
