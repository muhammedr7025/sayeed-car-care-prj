import type { ShiftCheckIn, ShiftRepo } from "@sayyed/types";
import type { PrismaClient, Shift as PrismaShift } from "@prisma/client";

function fromRow(row: PrismaShift): ShiftCheckIn {
  return {
    id: row.id,
    workerId: row.workerId,
    hubId: row.hubId,
    checkedInAt: row.checkedInAt.toISOString(),
    geo: { lat: row.lat, lng: row.lng },
    selfieStorageKey: row.selfieStorageKey,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `ShiftRepo` backed by the `Shift` table (PRD §9.1; WKR-1). */
export function createPrismaShiftRepo(prisma: PrismaClient): ShiftRepo {
  return {
    async checkIn(input) {
      return fromRow(
        await prisma.shift.create({
          data: {
            workerId: input.workerId,
            hubId: input.hubId,
            lat: input.geo.lat,
            lng: input.geo.lng,
            selfieStorageKey: input.selfieStorageKey,
          },
        })
      );
    },
  };
}
