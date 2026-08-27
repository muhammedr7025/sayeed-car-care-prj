import type { Society } from "../entities/geo";

/** Read port for admin-onboarded societies (PRD §8.2, §10.6, §11.2). */
export interface SocietyRepo {
  listByZone(zoneId: string): Promise<Society[]>;
}
