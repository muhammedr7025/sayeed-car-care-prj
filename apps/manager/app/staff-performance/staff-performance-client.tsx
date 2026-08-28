"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";

/**
 * Per-worker performance card for the manager's own zone (PERF-2) —
 * `manager.workerPerformance` (PERF-1) rolled up over a chosen date range.
 * The worker picker reuses `dispatch.zoneRoster`, same as `/dispatch` and
 * `/routes`.
 */
export function StaffPerformanceClient() {
  const { data: session } = useSession();
  const zoneId = session?.user?.zoneIds?.[0];
  const trpc = useTRPC();
  const [workerId, setWorkerId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const roster = useQuery({
    ...trpc.dispatch.zoneRoster.queryOptions({ zoneId: zoneId ?? "" }),
    enabled: Boolean(zoneId),
  });
  const range = from && to ? { from: `${from}T00:00:00+05:30`, to: `${to}T00:00:00+05:30` } : null;
  const performance = useQuery({
    ...trpc.manager.workerPerformance.queryOptions({ workerId, ...(range ?? { from: "", to: "" }) }),
    enabled: Boolean(workerId) && range != null,
  });

  if (!zoneId) {
    return (
      <main className="portal">
        <h1>Staff performance</h1>
        <p role="alert">Your account isn&apos;t assigned to a zone yet. Contact an admin.</p>
      </main>
    );
  }

  return (
    <main className="portal">
      <h1>Staff performance</h1>

      <label htmlFor="perf-worker">Worker</label>
      <select id="perf-worker" value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
        <option value="">Choose a worker</option>
        {(roster.data ?? []).map((w) => (
          <option key={w.workerId} value={w.workerId}>
            {w.fullName}
          </option>
        ))}
      </select>

      <label htmlFor="perf-from">From</label>
      <input id="perf-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      <label htmlFor="perf-to">To</label>
      <input id="perf-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />

      {performance.isLoading ? <p role="status">Loading performance…</p> : null}
      {performance.error ? <p role="alert">Could not load performance. Please try again.</p> : null}
      {performance.data ? (
        <dl>
          <dt>Jobs completed</dt>
          <dd>{performance.data.jobsCompleted}</dd>
          <dt>Punctuality</dt>
          <dd>{performance.data.punctualityPct}%</dd>
          <dt>Upsell conversion</dt>
          <dd>{performance.data.upsellConversionPct}%</dd>
          <dt>Average rating</dt>
          <dd>{performance.data.averageRating} ({performance.data.reviewCount} reviews)</dd>
        </dl>
      ) : null}
    </main>
  );
}
