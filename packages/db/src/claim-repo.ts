import type { ClaimRepo, DamageClaim, DamageClaimStatus } from "@sayyed/types";
import type { PrismaClient, DamageClaim as PrismaDamageClaim } from "@prisma/client";

const ACTIVE_CLAIM_STATUSES: readonly DamageClaimStatus[] = ["OPEN", "UNDER_REVIEW"];

function fromRow(row: PrismaDamageClaim): DamageClaim {
  return {
    id: row.id,
    bookingId: row.bookingId,
    jobId: row.jobId,
    customerId: row.customerId,
    description: row.description,
    status: row.status as DamageClaimStatus,
    managerId: row.managerId,
    managerRecommendsApprove: row.managerRecommendsApprove,
    compensationPaise: row.compensationPaise,
    resolvedByAdminId: row.resolvedByAdminId,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `ClaimRepo` backed by the `DamageClaim` table (CLAIM-1). The zone filter
 *  in `listForZone` is a live join through `Booking.address.zoneId`, same
 *  convention as `ConsumableRepo`/`NpsRepo`. */
export function createPrismaClaimRepo(prisma: PrismaClient): ClaimRepo {
  return {
    async create(input) {
      return fromRow(
        await prisma.damageClaim.create({
          data: {
            bookingId: input.bookingId,
            jobId: input.jobId,
            customerId: input.customerId,
            description: input.description,
            status: "OPEN",
          },
        })
      );
    },
    async getById(id) {
      const row = await prisma.damageClaim.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async getActiveForBooking(bookingId) {
      const row = await prisma.damageClaim.findFirst({
        where: { bookingId, status: { in: [...ACTIVE_CLAIM_STATUSES] } },
      });
      return row ? fromRow(row) : null;
    },
    async listForCustomer(customerId) {
      const rows = await prisma.damageClaim.findMany({ where: { customerId }, orderBy: { createdAt: "desc" } });
      return rows.map(fromRow);
    },
    async listForZone(zoneId, statuses) {
      const rows = await prisma.damageClaim.findMany({
        where: { status: { in: [...statuses] }, booking: { address: { zoneId } } },
        orderBy: { createdAt: "asc" },
      });
      return rows.map(fromRow);
    },
    async listAll(statuses) {
      const rows = await prisma.damageClaim.findMany({
        where: { status: { in: [...statuses] } },
        orderBy: { createdAt: "asc" },
      });
      return rows.map(fromRow);
    },
    async patch(id, patch) {
      return fromRow(await prisma.damageClaim.update({ where: { id }, data: patch as never }));
    },
  };
}
