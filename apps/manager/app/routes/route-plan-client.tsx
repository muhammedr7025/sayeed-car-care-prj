"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";

/**
 * The zone's clustered daily route plan (RTE-2) — a read-only view of
 * `manager.routePlan`'s suggestion. Worker ids are resolved to names via the
 * same `dispatch.zoneRoster` query MGR-2's dispatch screen already uses, so
 * this doesn't need its own name-lookup endpoint. Advisory only: a manager
 * can still override any of it via the existing `/dispatch` reassign flow.
 */
export function RoutePlanClient() {
  const { data: session } = useSession();
  const zoneId = session?.user?.zoneIds?.[0];
  const trpc = useTRPC();
  const [date, setDate] = useState("");

  const roster = useQuery({
    ...trpc.dispatch.zoneRoster.queryOptions({ zoneId: zoneId ?? "" }),
    enabled: Boolean(zoneId),
  });
  const plan = useQuery({
    ...trpc.manager.routePlan.queryOptions({ zoneId: zoneId ?? "", ...(date ? { date } : {}) }),
    enabled: Boolean(zoneId),
  });

  if (!zoneId) {
    return (
      <main className="portal">
        <h1>Route plan</h1>
        <p role="alert">Your account isn&apos;t assigned to a zone yet. Contact an admin.</p>
      </main>
    );
  }

  const nameFor = (workerId: string) => roster.data?.find((w) => w.workerId === workerId)?.fullName ?? workerId;

  return (
    <main className="portal">
      <h1>Route plan</h1>

      <label htmlFor="route-plan-date">Date</label>
      <input id="route-plan-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />

      {plan.isLoading ? <p role="status">Loading the route plan…</p> : null}
      {plan.error ? (
        <p role="alert">
          {plan.error instanceof Error && plan.error.message ? plan.error.message : "Could not load the route plan."}
        </p>
      ) : null}

      {plan.data ? (
        plan.data.length === 0 || plan.data.every((cluster) => cluster.jobIds.length === 0) ? (
          <p>No routes to plan — no jobs are dispatched and unstarted today.</p>
        ) : (
          <ul>
            {plan.data
              .filter((cluster) => cluster.jobIds.length > 0)
              .map((cluster) => (
                <li key={cluster.workerId}>
                  <strong>{nameFor(cluster.workerId)}</strong> — {cluster.jobIds.join(" → ")} (
                  {cluster.totalDurationMinutes} min)
                </li>
              ))}
          </ul>
        )
      ) : null}
    </main>
  );
}
