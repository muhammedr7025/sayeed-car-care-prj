"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { JOB_STATUSES, type JobStatus } from "@sayyed/types";
import { useTRPC } from "../../lib/trpc";

const columnLabel = (status: JobStatus) => status.replace(/_/g, " ").toLowerCase();

/**
 * Kanban job board (MGR-4) — one column per `JobStatus`, one card per
 * dispatched job. Dragging a card onto a worker in the roster reassigns it
 * (`dispatch.reassign`) — status itself only ever changes from the worker's
 * own geofenced/photo-gated actions, never from a manager drag.
 */
export function BoardClient() {
  const { data: session } = useSession();
  const zoneId = session?.user?.zoneIds?.[0];
  const trpc = useTRPC();
  const board = useQuery({
    ...trpc.manager.jobBoard.queryOptions({ zoneId: zoneId ?? "" }),
    enabled: Boolean(zoneId),
  });
  const roster = useQuery({
    ...trpc.dispatch.zoneRoster.queryOptions({ zoneId: zoneId ?? "" }),
    enabled: Boolean(zoneId),
  });
  const reassign = useMutation(trpc.dispatch.reassign.mutationOptions());
  const [error, setError] = useState<string | null>(null);

  if (!zoneId) {
    return (
      <main className="portal">
        <h1>Job board</h1>
        <p role="alert">Your account isn&apos;t assigned to a zone yet. Contact an admin.</p>
      </main>
    );
  }

  if (board.isLoading) {
    return (
      <main className="portal">
        <p role="status">Loading the job board…</p>
      </main>
    );
  }
  if (board.error) {
    return (
      <main className="portal">
        <p role="alert">Could not load the job board. Please try again.</p>
      </main>
    );
  }

  const cards = board.data ?? [];

  async function reassignTo(workerId: string, bookingId: string) {
    setError(null);
    try {
      await reassign.mutateAsync({ bookingId, workerId });
      await board.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reassign this job.");
    }
  }

  return (
    <main className="portal">
      <h1>Job board</h1>
      {error ? <p role="alert">{error}</p> : null}

      <div aria-label="Roster">
        {(roster.data ?? []).map((w) => (
          <div
            key={w.workerId}
            data-testid={`worker-${w.workerId}`}
            aria-label={w.fullName}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const bookingId = e.dataTransfer.getData("text/plain");
              if (bookingId) void reassignTo(w.workerId, bookingId);
            }}
          >
            {w.fullName}
          </div>
        ))}
      </div>

      {JOB_STATUSES.map((status) => (
        <section key={status} aria-label={columnLabel(status)}>
          <h2>{columnLabel(status)}</h2>
          <ul>
            {cards
              .filter((c) => c.status === status)
              .map((c) => (
                <li
                  key={c.jobId}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/plain", c.bookingId)}
                >
                  {c.vehicleMakeModel} · {c.workerName ?? "Unassigned"}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
