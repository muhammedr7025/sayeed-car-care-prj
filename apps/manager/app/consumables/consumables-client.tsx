"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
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
    </main>
  );
}
