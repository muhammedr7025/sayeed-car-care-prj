import type { BookingRepo, Booking } from "@sayyed/types";
import type { PrismaClient, Booking as PrismaBooking } from "@prisma/client";

function fromRow(row: PrismaBooking): Booking {
  return {
    id: row.id,
    customerId: row.customerId,
    vehicleId: row.vehicleId,
    addressId: row.addressId,
    serviceItemId: row.serviceItemId,
    addOnIds: row.addOnIds,
    slotStartsAt: row.slotStartsAt.toISOString(),
    slotEndsAt: row.slotEndsAt.toISOString(),
    status: row.status,
    priceTraceId: row.priceTraceId,
    totalPaise: row.totalPaise,
    paymentMode: row.paymentMode,
    walletAppliedPaise: row.walletAppliedPaise,
    ...(row.subscriptionId != null ? { subscriptionId: row.subscriptionId } : {}),
    ...(row.promoCode != null ? { promoCode: row.promoCode } : {}),
    ...(row.paymentId != null ? { paymentId: row.paymentId } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

/** `BookingRepo` backed by the `Booking` table (PRD §5, §12). */
export function createPrismaBookingRepo(prisma: PrismaClient): BookingRepo {
  return {
    async createDraft(draft) {
      const row = await prisma.booking.create({
        data: {
          customerId: draft.customerId,
          vehicleId: draft.vehicleId,
          addressId: draft.addressId,
          serviceItemId: draft.serviceItemId,
          addOnIds: draft.addOnIds,
          slotStartsAt: new Date(draft.slotStartsAt),
          slotEndsAt: new Date(draft.slotEndsAt),
          status: "DRAFT",
          priceTraceId: draft.priceTraceId,
          totalPaise: draft.totalPaise,
          walletAppliedPaise: draft.walletAppliedPaise ?? 0,
          ...(draft.promoCode ? { promoCode: draft.promoCode } : {}),
          ...(draft.subscriptionId ? { subscriptionId: draft.subscriptionId } : {}),
        },
      });
      return fromRow(row);
    },
    async getOwned(id, customerId) {
      const row = await prisma.booking.findFirst({ where: { id, customerId } });
      return row ? fromRow(row) : null;
    },
    async getById(id) {
      const row = await prisma.booking.findUnique({ where: { id } });
      return row ? fromRow(row) : null;
    },
    async setStatus(id, status) {
      return fromRow(await prisma.booking.update({ where: { id }, data: { status } }));
    },
    async confirmPayAfter(id) {
      return fromRow(
        await prisma.booking.update({
          where: { id },
          data: { status: "CONFIRMED", paymentMode: "PAY_AFTER" },
        })
      );
    },
  };
}
