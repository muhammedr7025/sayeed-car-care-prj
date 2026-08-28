import type { Society } from "../entities/geo";

export type NewSociety = Omit<Society, "id" | "createdAt">;

/** Read + admin-write port for onboarded societies (PRD §8.2, §10.6, §11.2). */
export interface SocietyRepo {
  listByZone(zoneId: string): Promise<Society[]>;
  /** Admin onboarding (ADM-4), one at a time or a bulk import. */
  create(input: NewSociety): Promise<Society>;
  createMany(inputs: readonly NewSociety[]): Promise<Society[]>;
  /** Case-insensitive substring match on `name`, across every zone (LOC-3) —
   *  the address-search box's proxy for "search among partnered societies"
   *  until a live Places key (`INF-5`) exists. */
  search(query: string): Promise<Society[]>;
  getById(id: string): Promise<Society | null>;
}
