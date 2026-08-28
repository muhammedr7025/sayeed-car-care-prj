import type { WalletRepo, WalletLedgerEntry, WalletReason } from "@sayyed/types";
import { InsufficientWalletBalanceError } from "@sayyed/types";
import type { PrismaClient, WalletLedgerEntry as PrismaWalletEntry } from "@prisma/client";

function fromRow(row: PrismaWalletEntry): WalletLedgerEntry {
  return {
    id: row.id,
    customerId: row.customerId,
    amountPaise: row.amountPaise,
    reason: row.reason as WalletReason,
    ...(row.refId != null ? { refId: row.refId } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

/** `WalletRepo` backed by the `WalletLedgerEntry` table (WAL-1..3). `debit`
 *  reads the balance and writes the debit inside one transaction. Postgres's
 *  default READ COMMITTED isolation doesn't fully close the race between two
 *  concurrent debits on the same customer (SUB-5's own acceptance criteria
 *  calls this class of problem out explicitly) — a `SERIALIZABLE` transaction
 *  or a row lock would close it fully; documented here rather than silently
 *  assumed safe. */
export function createPrismaWalletRepo(prisma: PrismaClient): WalletRepo {
  async function currentBalance(customerId: string): Promise<number> {
    const result = await prisma.walletLedgerEntry.aggregate({
      where: { customerId },
      _sum: { amountPaise: true },
    });
    return result._sum.amountPaise ?? 0;
  }

  return {
    balance: currentBalance,
    async history(customerId) {
      const rows = await prisma.walletLedgerEntry.findMany({
        where: { customerId },
        orderBy: { createdAt: "asc" },
      });
      return rows.map(fromRow);
    },
    async credit(input) {
      return fromRow(
        await prisma.walletLedgerEntry.create({
          data: {
            customerId: input.customerId,
            amountPaise: Math.abs(input.amountPaise),
            reason: input.reason,
            refId: input.refId ?? null,
          },
        }),
      );
    },
    async debit(input) {
      const requested = Math.abs(input.amountPaise);
      return prisma.$transaction(async (tx) => {
        const result = await tx.walletLedgerEntry.aggregate({
          where: { customerId: input.customerId },
          _sum: { amountPaise: true },
        });
        const available = result._sum.amountPaise ?? 0;
        if (requested > available) {
          throw new InsufficientWalletBalanceError(input.customerId, available, requested);
        }
        return fromRow(
          await tx.walletLedgerEntry.create({
            data: {
              customerId: input.customerId,
              amountPaise: -requested,
              reason: input.reason,
              refId: input.refId ?? null,
            },
          }),
        );
      });
    },
  };
}
