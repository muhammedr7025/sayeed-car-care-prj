"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CONSUMABLE_ITEMS, type ConsumableItem } from "@sayyed/types";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";

const itemLabel = (item: string) => item.replace(/_/g, " ").toLowerCase();

/**
 * Restock alerts (WKR-2) — per-item consumable usage totals for the
 * manager's own zone over a date range, flagged once they cross
 * `RESTOCK_THRESHOLDS`. `consumable.zoneUsage` re-checks zone access
 * server-side regardless of what this page requests.
 */
export function ConsumablesClient() {
  const { data: session } = useSession();
  const zoneId = session?.user?.zoneIds?.[0];
  const trpc = useTRPC();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = from && to ? { from: `${from}T00:00:00+05:30`, to: `${to}T00:00:00+05:30` } : null;
  const usage = useQuery({
    ...trpc.consumable.zoneUsage.queryOptions({ zoneId: zoneId ?? "", ...(range ?? { from: "", to: "" }) }),
    enabled: Boolean(zoneId) && range != null,
  });

  const levels = useQuery({
    ...trpc.consumable.hubLevels.queryOptions({ zoneId: zoneId ?? "" }),
    enabled: Boolean(zoneId),
  });
  const restock = useMutation(trpc.consumable.restock.mutationOptions());
  const [restockItem, setRestockItem] = useState<ConsumableItem | "">("");
  const [restockQuantity, setRestockQuantity] = useState("");
  const [restockError, setRestockError] = useState<string | null>(null);

  const [anomalyItem, setAnomalyItem] = useState<ConsumableItem | "">("");
  const [anomalyFrom, setAnomalyFrom] = useState("");
  const [anomalyTo, setAnomalyTo] = useState("");
  const anomalyRange =
    anomalyItem && anomalyFrom && anomalyTo
      ? { item: anomalyItem, from: `${anomalyFrom}T00:00:00+05:30`, to: `${anomalyTo}T00:00:00+05:30` }
      : null;
  const anomalies = useQuery({
    ...trpc.consumable.usageAnomalies.queryOptions({ zoneId: zoneId ?? "", ...(anomalyRange ?? { item: "WAX_ML", from: "", to: "" }) }),
    enabled: Boolean(zoneId) && anomalyRange != null,
  });

  async function handleRestock() {
    if (!restockItem || !restockQuantity) return;
    setRestockError(null);
    try {
      await restock.mutateAsync({ zoneId: zoneId!, item: restockItem, quantity: Number(restockQuantity) });
      await levels.refetch();
      setRestockQuantity("");
    } catch (err) {
      setRestockError(err instanceof Error ? err.message : "Could not restock this item.");
    }
  }

  if (!zoneId) {
    return (
      <main className="portal">
        <h1>Restock alerts</h1>
        <p role="alert">Your account isn&apos;t assigned to a zone yet. Contact an admin.</p>
      </main>
    );
  }

  return (
    <main className="portal">
      <h1>Restock alerts</h1>

      <label htmlFor="usage-from">From</label>
      <input id="usage-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      <label htmlFor="usage-to">To</label>
      <input id="usage-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />

      {usage.isLoading ? <p role="status">Loading consumable usage…</p> : null}
      {usage.error ? <p role="alert">Could not load consumable usage. Please try again.</p> : null}
      {usage.data ? (
        usage.data.length === 0 ? (
          <p>No consumable usage logged for this window.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Used</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {usage.data.map((row) => (
                <tr key={row.item}>
                  <td>{itemLabel(row.item)}</td>
                  <td>{row.totalQuantity}</td>
                  <td>{row.restockNeeded ? "Restock needed" : "OK"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : null}

      <h2>Stock levels</h2>
      {levels.isLoading ? <p role="status">Loading stock levels…</p> : null}
      {levels.error ? <p role="alert">Could not load stock levels. Please try again.</p> : null}
      {levels.data ? (
        levels.data.length === 0 ? (
          <p>No stock tracked yet — the first restock of an item starts tracking it.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Quantity on hand</th>
              </tr>
            </thead>
            <tbody>
              {levels.data.map((row) => (
                <tr key={row.item}>
                  <td>{itemLabel(row.item)}</td>
                  <td>{row.quantityOnHand}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : null}

      <label htmlFor="restock-item">Item</label>
      <select id="restock-item" value={restockItem} onChange={(e) => setRestockItem(e.target.value as ConsumableItem)}>
        <option value="">Choose an item</option>
        {CONSUMABLE_ITEMS.map((item) => (
          <option key={item} value={item}>
            {itemLabel(item)}
          </option>
        ))}
      </select>
      <label htmlFor="restock-quantity">Quantity</label>
      <input
        id="restock-quantity"
        type="number"
        value={restockQuantity}
        onChange={(e) => setRestockQuantity(e.target.value)}
      />
      {restockError ? <p role="alert">{restockError}</p> : null}
      <Button type="button" disabled={!restockItem || !restockQuantity} onClick={() => void handleRestock()}>
        Restock
      </Button>

      <h2>Usage anomalies</h2>
      <label htmlFor="anomaly-item">Anomaly item</label>
      <select id="anomaly-item" value={anomalyItem} onChange={(e) => setAnomalyItem(e.target.value as ConsumableItem)}>
        <option value="">Choose an item</option>
        {CONSUMABLE_ITEMS.map((item) => (
          <option key={item} value={item}>
            {itemLabel(item)}
          </option>
        ))}
      </select>
      <label htmlFor="anomaly-from">Anomaly from</label>
      <input id="anomaly-from" type="date" value={anomalyFrom} onChange={(e) => setAnomalyFrom(e.target.value)} />
      <label htmlFor="anomaly-to">Anomaly to</label>
      <input id="anomaly-to" type="date" value={anomalyTo} onChange={(e) => setAnomalyTo(e.target.value)} />

      {anomalies.isLoading ? <p role="status">Loading usage anomalies…</p> : null}
      {anomalies.error ? <p role="alert">Could not load usage anomalies. Please try again.</p> : null}
      {anomalies.data ? (
        anomalies.data.filter((a) => a.flagged).length === 0 ? (
          <p>No usage anomalies flagged for this window.</p>
        ) : (
          <ul>
            {anomalies.data
              .filter((a) => a.flagged)
              .map((a) => (
                <li key={a.workerId}>
                  {a.workerId} — {a.usagePerJob.toFixed(1)} per job vs. a median of {a.medianUsagePerJob.toFixed(1)} (flagged)
                </li>
              ))}
          </ul>
        )
      ) : null}
    </main>
  );
}
