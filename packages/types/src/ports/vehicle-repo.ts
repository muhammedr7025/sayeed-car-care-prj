import type { Vehicle } from "../entities/identity";

/** A vehicle before the store assigns `id` / `createdAt`. */
export type NewVehicle = Omit<Vehicle, "id" | "createdAt">;

/**
 * Persistence port for the customer garage (PRD §8.1). Lives here so both the
 * API layer (in-memory impl for tests) and `@sayyed/db` (Prisma impl) can depend
 * on it without a cycle.
 */
export interface VehicleRepo {
  listByOwner(ownerId: string): Promise<Vehicle[]>;
  getById(id: string): Promise<Vehicle | null>;
  create(vehicle: NewVehicle): Promise<Vehicle>;
  /** False if the vehicle does not exist or is not owned by `ownerId`. */
  deleteOwned(id: string, ownerId: string): Promise<boolean>;
}
