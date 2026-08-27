import type { WaitlistRepo } from "@sayyed/types";
import type { PrismaClient } from "@prisma/client";

/** `WaitlistRepo` backed by `WaitlistLead` (PRD §8.2). */
export function createPrismaWaitlistRepo(prisma: PrismaClient): WaitlistRepo {
  return {
    async addLead(lead) {
      await prisma.waitlistLead.create({
        data: {
          customerId: lead.customerId,
          pincode: lead.pincode,
          lat: lead.lat,
          lng: lead.lng,
        },
      });
    },
  };
}
