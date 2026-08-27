import { describe, it, expect } from "vitest";
import { withRollback } from "./testing";
import { createPrismaVehicleRepo } from "./vehicle-repo";

/**
 * Integration test — runs against a real Postgres and rolls everything back.
 * Excluded from `pnpm test`; runs via `pnpm --filter @sayyed/db test:integration`
 * and the CI `integration` job.
 */
describe("createPrismaVehicleRepo (integration)", () => {
  it("persists, reads and deletes a vehicle", async () => {
    await withRollback(async (tx) => {
      const owner = await tx.user.create({
        data: {
          role: "customer",
          fullName: "Integration Test",
          phone: `+9198${String(Date.now()).slice(-8)}`,
        },
      });

      const repo = createPrismaVehicleRepo(tx);
      const created = await repo.create({
        ownerId: owner.id,
        segment: "SUV",
        make: "BMW",
        model: "X5",
        photoStorageKeys: [],
      });

      expect(created.id).toBeTruthy();
      expect((await repo.getById(created.id))?.make).toBe("BMW");
      expect((await repo.listByOwner(owner.id)).map((v) => v.id)).toEqual([created.id]);

      expect(await repo.deleteOwned(created.id, owner.id)).toBe(true);
      expect(await repo.getById(created.id)).toBeNull();
    });
  });
});
