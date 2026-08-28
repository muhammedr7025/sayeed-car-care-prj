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
    async findByEmail(email) {
      const row = await prisma.user.findUnique({ where: { email } });
      return row ? fromRow(row) : null;
    },
    async updateProfile(id, patch) {
      return fromRow(
        await prisma.user.update({
          where: { id },
          data: {
            ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}),
            ...(patch.email !== undefined ? { email: patch.email } : {}),
          },
        })
      );
    },
    async createCustomer({ phone, fullName }) {
      return fromRow(
        await prisma.user.create({
          data: { phone, fullName: fullName ?? "New Customer", role: "customer", zoneIds: [] },
        })
      );
    },
    async createStaff({ phone, fullName, role, zoneIds }) {
      return fromRow(
        await prisma.user.create({
          data: { phone, fullName, role, zoneIds: zoneIds ?? [], verified: true },
        })
      );
    },
    async updateRole(id, patch) {
      return fromRow(
        await prisma.user.update({
          where: { id },
          data: {
            ...(patch.role !== undefined ? { role: patch.role } : {}),
            ...(patch.zoneIds !== undefined ? { zoneIds: patch.zoneIds } : {}),
          },
        })
      );
    },
  };
}
