import type { OtpChallenge, OtpStore } from "@sayyed/auth";
import type { PrismaClient } from "@prisma/client";

/** Shape of an `OtpChallenge` row — millisecond timestamps become `DateTime`. */
export interface OtpChallengeRow {
  id: string;
  phone: string;
  codeHash: string;
  createdAt: Date;
  expiresAt: Date;
  attempts: number;
  consumed: boolean;
}

function toRow(challenge: OtpChallenge): OtpChallengeRow {
  return {
    id: challenge.id,
    phone: challenge.phone,
    codeHash: challenge.codeHash,
    createdAt: new Date(challenge.createdAtMs),
    expiresAt: new Date(challenge.expiresAtMs),
    attempts: challenge.attempts,
    consumed: challenge.consumed,
  };
}

function fromRow(row: OtpChallengeRow): OtpChallenge {
  return {
    id: row.id,
    phone: row.phone,
    codeHash: row.codeHash,
    createdAtMs: row.createdAt.getTime(),
    expiresAtMs: row.expiresAt.getTime(),
    attempts: row.attempts,
    consumed: row.consumed,
  };
}

/** `OtpStore` backed by the `OtpChallenge` table (PRD §8.1). */
export function createPrismaOtpStore(prisma: PrismaClient): OtpStore {
  return {
    async create(challenge) {
      await prisma.otpChallenge.create({ data: toRow(challenge) });
    },
    async get(id) {
      const row = await prisma.otpChallenge.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async save(challenge) {
      const { id, ...rest } = toRow(challenge);
      await prisma.otpChallenge.update({ where: { id }, data: rest });
    },
    countSince(phone, sinceMs) {
      return prisma.otpChallenge.count({
        where: { phone, createdAt: { gte: new Date(sinceMs) } },
      });
    },
  };
}
