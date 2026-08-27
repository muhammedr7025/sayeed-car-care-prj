import { TRPCError } from "@trpc/server";
import type {
  Vehicle,
  VehicleRepo,
  ServiceCatalogItem,
  CatalogRepo,
  SchedulingRepo,
} from "@sayyed/types";

/** The persistence ports the routers use. Assembled per portal in the route handler. */
export interface Repos {
  vehicle: VehicleRepo;
  catalog: CatalogRepo;
  scheduling: SchedulingRepo;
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

/** In-memory `CatalogRepo` for tests and local dev. */
export function createInMemoryCatalogRepo(seed: ServiceCatalogItem[] = []): CatalogRepo {
  const items = [...seed];
  return {
    async listActive(filter) {
      return items.filter((i) => i.active && (!filter?.tier || i.tier === filter.tier));
    },
    async getById(id) {
      return items.find((i) => i.id === id) ?? null;
    },
  };
}

export interface InMemorySchedulingSeed {
  activeZoneIds?: readonly string[];
  capacityByZone?: Readonly<Record<string, number>>;
  assignments?: readonly { zoneId: string; startsAt: string; endsAt: string }[];
}

/** In-memory `SchedulingRepo` for tests and local dev. */
export function createInMemorySchedulingRepo(seed: InMemorySchedulingSeed = {}): SchedulingRepo {
  const active = new Set(seed.activeZoneIds ?? []);
  const capacity = seed.capacityByZone ?? {};
  const assignments = seed.assignments ?? [];

  return {
    async isZoneActive(zoneId) {
      return active.has(zoneId);
    },
    async zoneCapacity(zoneId) {
      return capacity[zoneId] ?? 0;
    },
    async overlappingAssignments(zoneId, startsAtIso, endsAtIso) {
      const start = Date.parse(startsAtIso);
      const end = Date.parse(endsAtIso);
      return assignments.filter(
        (a) =>
          a.zoneId === zoneId &&
          Date.parse(a.startsAt) < end &&
          Date.parse(a.endsAt) > start
      ).length;
    },
  };
}
