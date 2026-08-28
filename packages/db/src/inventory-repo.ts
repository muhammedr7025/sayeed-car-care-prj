import type { InventoryRepo, InventoryStockLevel, ConsumableItem } from "@sayyed/types";
import { InsufficientStockError } from "@sayyed/types";
import type { PrismaClient, InventoryStock as PrismaInventoryStock } from "@prisma/client";

function fromRow(row: PrismaInventoryStock): InventoryStockLevel {
  return { hubId: row.hubId, item: row.item as ConsumableItem, quantityOnHand: row.quantityOnHand };
}

/** `InventoryRepo` backed by the `InventoryStock` table (INV2-1). `decrement`
 *  reads and writes inside one transaction so a concurrent decrement against
 *  the same (hub, item) can't both pass the check. */
export function createPrismaInventoryRepo(prisma: PrismaClient): InventoryRepo {
  return {
    async levelFor(hubId, item) {
      const row = await prisma.inventoryStock.findUnique({ where: { hubId_item: { hubId, item } } });
      return row ? row.quantityOnHand : null;
    },
    async levelsForHub(hubId) {
      const rows = await prisma.inventoryStock.findMany({ where: { hubId } });
      return rows.map(fromRow);
    },
    async decrement(hubId, item, quantity) {
      return prisma.$transaction(async (tx) => {
        const row = await tx.inventoryStock.findUnique({ where: { hubId_item: { hubId, item } } });
        if (!row) return null; // untracked — no constraint
        if (quantity > row.quantityOnHand) {
          throw new InsufficientStockError(hubId, item, row.quantityOnHand, quantity);
        }
        return fromRow(
          await tx.inventoryStock.update({
            where: { hubId_item: { hubId, item } },
            data: { quantityOnHand: { decrement: quantity } },
          }),
        );
      });
    },
    async restock(hubId, item, quantity) {
      return fromRow(
        await prisma.inventoryStock.upsert({
          where: { hubId_item: { hubId, item } },
          create: { hubId, item, quantityOnHand: quantity },
          update: { quantityOnHand: { increment: quantity } },
        }),
      );
    },
  };
}
