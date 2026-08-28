import type { PriceRule } from "../entities/catalog";

export type NewPriceRule = Omit<PriceRule, "id">;
export type PriceRulePatch = Partial<Omit<PriceRule, "id" | "kind">>;

/** Admin CRUD for dynamic-pricing rules (ADM-2). The Pricing Engine reads
 *  these live — an edit is reflected on the next quote. */
export interface PriceRuleRepo {
  list(): Promise<PriceRule[]>;
  create(rule: NewPriceRule): Promise<PriceRule>;
  update(id: string, patch: PriceRulePatch): Promise<PriceRule>;
}

export interface AuditEntry {
  id: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
  createdAt: string;
}

/** Append-only audit trail for admin config changes (ADM-2). */
export interface AuditRepo {
  record(entry: Omit<AuditEntry, "id" | "createdAt">): Promise<AuditEntry>;
  listRecent(limit: number): Promise<AuditEntry[]>;
}
