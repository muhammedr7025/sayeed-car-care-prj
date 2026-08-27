import type { Society } from "../entities/geo";

/** Read port for admin-onboarded societies (PRD §8.2, §10.6, §11.2). */
export interface SocietyRepo {
  listByZone(zoneId: string): Promise<Society[]>;
  /** Case-insensitive substring match on `name`, across every zone (LOC-3) —
   *  the address-search box's proxy for "search among partnered societies"
   *  until a live Places key (`INF-5`) exists. */
  search(query: string): Promise<Society[]>;
  getById(id: string): Promise<Society | null>;
}
