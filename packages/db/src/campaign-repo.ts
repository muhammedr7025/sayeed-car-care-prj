import type { CampaignRepo, Campaign } from "@sayyed/types";
import type { PrismaClient, Campaign as PrismaCampaign } from "@prisma/client";
import { Prisma } from "@prisma/client";

function fromRow(row: PrismaCampaign): Campaign {
  return {
    id: row.id,
    name: row.name,
    segmentFilter: row.segmentFilter as Record<string, unknown>,
    messageBody: row.messageBody,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `CampaignRepo` backed by `Campaign`/`CampaignSend` (MKT-2). The `@@unique`
 *  on `[campaignId, customerId]` is the idempotency guarantee — a concurrent
 *  double-send races on the insert and the loser catches P2002. */
export function createPrismaCampaignRepo(prisma: PrismaClient): CampaignRepo {
  return {
    async create(input) {
      return fromRow(
        await prisma.campaign.create({
          data: {
            name: input.name,
            segmentFilter: input.segmentFilter as Prisma.InputJsonValue,
            messageBody: input.messageBody,
          },
        })
      );
    },
    async getById(id) {
      const row = await prisma.campaign.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async listAll() {
      const rows = await prisma.campaign.findMany({ orderBy: { createdAt: "desc" } });
      return rows.map(fromRow);
    },
    async recordSendIfNew(campaignId, customerId) {
      try {
        await prisma.campaignSend.create({ data: { campaignId, customerId } });
        return true;
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          return false;
        }
        throw err;
      }
    },
  };
}
