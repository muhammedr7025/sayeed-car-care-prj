import { TRPCError } from "@trpc/server";
import type {
  Vehicle,
  VehicleRepo,
  ServiceCatalogItem,
  AddOn,
  CatalogRepo,
  SchedulingRepo,
  AddressRepo,
  AddressResolution,
  BookingRepo,
  Booking,
  BookingStatus,
  ProcessedEventStore,
} from "@sayyed/types";

/** The persistence ports the routers use. Assembled per portal in the route handler. */
export interface Repos {
  vehicle: VehicleRepo;
  catalog: CatalogRepo;
  scheduling: SchedulingRepo;
  address: AddressRepo;
  booking: BookingRepo;
  /** Payment-webhook idempotency (PRD §8.4). */
  processedEvents: ProcessedEventStore;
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
    async getById(id) {
      return byId.get(id) ?? null;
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
export function createInMemoryCatalogRepo(
  seed: ServiceCatalogItem[] = [],
  addOnSeed: AddOn[] = []
): CatalogRepo {
  const items = [...seed];
  const addOns = new Map<string, AddOn>(addOnSeed.map((a) => [a.id, a]));
  return {
    async listActive(filter) {
      return items.filter((i) => i.active && (!filter?.tier || i.tier === filter.tier));
    },
    async getById(id) {
      return items.find((i) => i.id === id) ?? null;
    },
    async addOnsByIds(ids) {
      return ids.map((id) => addOns.get(id)).filter((a): a is AddOn => a != null);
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
        (a) => a.zoneId === zoneId && Date.parse(a.startsAt) < end && Date.parse(a.endsAt) > start
      ).length;
    },
  };
}

/** In-memory `AddressRepo` for tests and local dev. */
export function createInMemoryAddressRepo(
  seed: Array<AddressResolution & { ownerId: string }> = []
): AddressRepo {
  return {
    async getOwned(id, ownerId) {
      const found = seed.find((a) => a.id === id && a.ownerId === ownerId);
      return found ? { id: found.id, zoneId: found.zoneId } : null;
    },
  };
}

/** In-memory `BookingRepo` for tests and local dev. */
export function createInMemoryBookingRepo(seed: Booking[] = []): BookingRepo {
  const byId = new Map<string, Booking>(seed.map((b) => [b.id, b]));
  let counter = seed.length;

  return {
    async createDraft(draft) {
      counter += 1;
      const booking: Booking = {
        id: `bk_${counter}`,
        customerId: draft.customerId,
        vehicleId: draft.vehicleId,
        addressId: draft.addressId,
        serviceItemId: draft.serviceItemId,
        addOnIds: [...draft.addOnIds],
        slotStartsAt: draft.slotStartsAt,
        slotEndsAt: draft.slotEndsAt,
        status: "DRAFT",
        priceTraceId: draft.priceTraceId,
        totalPaise: draft.totalPaise,
        ...(draft.promoCode ? { promoCode: draft.promoCode } : {}),
        createdAt: new Date().toISOString(),
      };
      byId.set(booking.id, booking);
      return booking;
    },
    async getOwned(id, customerId) {
      const found = byId.get(id);
      return found && found.customerId === customerId ? found : null;
    },
    async getById(id) {
      return byId.get(id) ?? null;
    },
    async setStatus(id: string, status: BookingStatus) {
      const found = byId.get(id);
      if (!found) throw new Error(`booking ${id} not found`);
      const updated = { ...found, status };
      byId.set(id, updated);
      return updated;
    },
  };
}
