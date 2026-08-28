import type { ConsumableItem } from "../domain";
import type { ConsumableUsageEntry } from "../entities/consumable";

export interface RestockAlert {
  item: ConsumableItem;
  totalQuantity: number;
  /** `totalQuantity >= RESTOCK_THRESHOLDS[item]` for the queried window. */
  restockNeeded: boolean;
}

/** One worker's usage of a single item, ready for anomaly comparison
 *  (INV2-3/4). `jobCount` is the number of distinct jobs the worker logged
 *  *this item* against in range — not every job they worked in the window,
 *  which would need a data source outside this module's scope. A
 *  documented simplification: this compares "usage per job the item was
 *  used on," not "usage per job worked overall." */
export interface WorkerItemUsage {
  workerId: string;
  totalQuantity: number;
  jobCount: number;
}

/** Consumable-usage log persistence (WKR-2, inventory-light). */
export interface ConsumableRepo {
  logUsage(input: { jobId: string; item: ConsumableItem; quantity: number }): Promise<ConsumableUsageEntry>;
  forJob(jobId: string): Promise<ConsumableUsageEntry[]>;
  /** Totals per item across every job in `zoneId` within `[fromIso, toIso)` —
   *  the feed for a manager's restock alerts. */
  usageSummaryForZone(params: { zoneId: string; fromIso: string; toIso: string }): Promise<RestockAlert[]>;
  /** Per-worker usage of one item across jobs in `zoneId` within
   *  `[fromIso, toIso)` — the feed for wastage/pilferage anomaly flagging. */
  usageByWorkerForZone(params: {
    zoneId: string;
    item: ConsumableItem;
    fromIso: string;
    toIso: string;
  }): Promise<WorkerItemUsage[]>;
}
