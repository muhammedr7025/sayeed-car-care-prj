import type { Address, AddressRepo, NewAddress } from "@sayyed/types";
import type { PrismaClient, Address as PrismaAddress } from "@prisma/client";

function fromRow(row: PrismaAddress): Address {
  return {
    id: row.id,
    ownerId: row.ownerId,
    line: row.line,
    pincode: row.pincode,
    geo: { lat: row.lat, lng: row.lng },
    zoneId: row.zoneId,
    ...(row.societyId != null ? { societyId: row.societyId } : {}),
    ...(row.towerOrBlock != null ? { towerOrBlock: row.towerOrBlock } : {}),
    ...(row.flatOrUnit != null ? { flatOrUnit: row.flatOrUnit } : {}),
    ...(row.parkingSlot != null ? { parkingSlot: row.parkingSlot } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

function toCreateData(address: NewAddress) {
  return {
    ownerId: address.ownerId,
    line: address.line,
    pincode: address.pincode,
    lat: address.geo.lat,
    lng: address.geo.lng,
    zoneId: address.zoneId,
    societyId: address.societyId ?? null,
    towerOrBlock: address.towerOrBlock ?? null,
    flatOrUnit: address.flatOrUnit ?? null,
    parkingSlot: address.parkingSlot ?? null,
  };
}

/** `AddressRepo` backed by the `Address` table (PRD §8.2). */
export function createPrismaAddressRepo(prisma: PrismaClient): AddressRepo {
  return {
    async create(address) {
      return fromRow(await prisma.address.create({ data: toCreateData(address) }));
    },
    async getOwned(id, ownerId) {
      const row = await prisma.address.findFirst({
        where: { id, ownerId },
        select: { id: true, zoneId: true },
      });
      return row ? { id: row.id, zoneId: row.zoneId } : null;
    },
    async getZoneId(id) {
      const row = await prisma.address.findUnique({ where: { id }, select: { zoneId: true } });
      return row?.zoneId ?? null;
    },
    async listByOwner(ownerId) {
      const rows = await prisma.address.findMany({
        where: { ownerId },
        orderBy: { createdAt: "desc" },
      });
      return rows.map(fromRow);
    },
  };
}
