import { TRPCError } from "@trpc/server";
import type { Vehicle, VehicleRepo } from "@sayyed/types";

/** The persistence ports the routers use. Assembled per portal in the route handler. */
export interface Repos {
  vehicle: VehicleRepo;
}

/** Throws `NOT_IMPLEMENTED` unless the context carries a repos bundle. */
export function assertRepos<T extends { repos: Repos | null }>(
  ctx: T
): asserts ctx is T & { repos: Repos } {
  if (!ctx.repos) {
    throw new TRPCError({ code: "NOT_IMPLEMENTED", message: "repositories not configured" });
  }
}

/** In-memory `VehicleRepo` for tests and local dev. */
export function createInMemoryVehicleRepo(seed: Vehicle[] = []): VehicleRepo {
  const byId = new Map<string, Vehicle>(seed.map((v) => [v.id, v]));
  let counter = seed.length;

  return {
    async listByOwner(ownerId) {
      return [...byId.values()].filter((v) => v.ownerId === ownerId);
    },
    async create(input) {
      counter += 1;
      const vehicle: Vehicle = {
        ...input,
        id: `veh_${counter}`,
        createdAt: new Date().toISOString(),
      };
      byId.set(vehicle.id, vehicle);
      return vehicle;
    },
    async deleteOwned(id, ownerId) {
      const found = byId.get(id);
      if (!found || found.ownerId !== ownerId) return false;
      byId.delete(id);
      return true;
    },
  };
}
