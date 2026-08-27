import type { AddressRepo } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `AddressRepo` backed by the `Address` table (PRD §8.2). */
export function createPrismaAddressRepo(prisma: PrismaClient): AddressRepo {
  return {
    async getOwned(id, ownerId) {
      const row = await prisma.address.findFirst({
        where: { id, ownerId },
        select: { id: true, zoneId: true },
      });
      return row ? { id: row.id, zoneId: row.zoneId } : null;
    },
  };
}
