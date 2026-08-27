"use client";

import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "../lib/trpc";

/**
 * Zone dashboard (MGR-1) — today's operational snapshot for the manager's
 * own zone. `session.user.zoneIds` (INF-3) drives which zone is queried;
 * `manager.dashboard` itself re-checks zone access server-side
 * (`assertZoneAccess`) regardless of what this page requests, so a manager
 * can never see another zone's numbers even via a forged request.
 */
export function DashboardClient() {
  const { data: session } = useSession();
  const zoneId = session?.user?.zoneIds?.[0];
  const trpc = useTRPC();
  const dashboard = useQuery({
    ...trpc.manager.dashboard.queryOptions({ zoneId: zoneId ?? "" }),
    enabled: Boolean(zoneId),
  });

  if (!zoneId) {
    return (
      <main className="portal">
        <h1>Manager Portal</h1>
        <p role="alert">Your account isn&apos;t assigned to a zone yet. Contact an admin.</p>
      </main>
    );
  }

  if (dashboard.isLoading) {
    return (
      <main className="portal">
        <p role="status">Loading your zone dashboard…</p>
      </main>
    );
  }
  if (dashboard.error || !dashboard.data) {
    return (
      <main className="portal">
        <p role="alert">Could not load your zone dashboard. Please try again.</p>
      </main>
    );
  }

  const snapshot = dashboard.data;

  return (
    <main className="portal">
      <h1>Manager Portal</h1>
      <dl>
        <dt>Bookings today</dt>
        <dd>{snapshot.bookingsToday}</dd>
        <dt>Jobs in progress</dt>
        <dd>{snapshot.jobsInProgress}</dd>
        <dt>Completed today</dt>
        <dd>{snapshot.completedToday}</dd>
        <dt>Pending today</dt>
        <dd>{snapshot.pendingToday}</dd>
        <dt>SLA breaches</dt>
        <dd>{snapshot.slaBreaches}</dd>
        <dt>Open escalations</dt>
        <dd>{snapshot.openEscalations}</dd>
      </dl>
    </main>
  );
}
