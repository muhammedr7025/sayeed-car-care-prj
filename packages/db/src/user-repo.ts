import type { User, UserRepo } from "@sayyed/types";
import type { PrismaClient, User as PrismaUser } from "@prisma/client";

function fromRow(row: PrismaUser): User {
  return {
    id: row.id,
    role: row.role,
    fullName: row.fullName,
    phone: row.phone,
    ...(row.email != null ? { email: row.email } : {}),
    zoneIds: row.zoneIds,
    verified: row.verified,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `UserRepo` backed by the `User` table (PRD §8.1, §9.1; AUTH-3). A freshly
 *  auto-provisioned customer has no name yet — PROF-1 lets them set one. */
export function createPrismaUserRepo(prisma: PrismaClient): UserRepo {
  return {
    async findByPhone(phone) {
      const row = await prisma.user.findUnique({ where: { phone } });
      return row ? fromRow(row) : null;
    },
    async findById(id) {
      const row = await prisma.user.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async createCustomer({ phone, fullName }) {
      return fromRow(
        await prisma.user.create({
          data: { phone, fullName: fullName ?? "New Customer", role: "customer", zoneIds: [] },
        })
      );
    },
  };
}
