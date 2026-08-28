import type { ConsumableItem } from "../domain";
import type { ConsumableUsageEntry } from "../entities/consumable";

export interface RestockAlert {
  item: ConsumableItem;
  totalQuantity: number;
  /** `totalQuantity >= RESTOCK_THRESHOLDS[item]` for the queried window. */
  restockNeeded: boolean;
}

/** Consumable-usage log persistence (WKR-2, inventory-light). */
export interface ConsumableRepo {
  logUsage(input: { jobId: string; item: ConsumableItem; quantity: number }): Promise<ConsumableUsageEntry>;
  forJob(jobId: string): Promise<ConsumableUsageEntry[]>;
  /** Totals per item across every job in `zoneId` within `[fromIso, toIso)` —
   *  the feed for a manager's restock alerts. */
  usageSummaryForZone(params: { zoneId: string; fromIso: string; toIso: string }): Promise<RestockAlert[]>;
}
