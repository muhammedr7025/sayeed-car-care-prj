"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";

/**
 * Manual dispatch (MGR-2) — assign or reassign a worker on a booking in the
 * manager's own zone. `zoneRoster` lists everyone who's had a shift at the
 * zone's hub; `dispatch.assign`/`reassign` re-check zone access server-side.
 */
export function DispatchClient() {
  const { data: session } = useSession();
  const zoneId = session?.user?.zoneIds?.[0];
  const trpc = useTRPC();
  const roster = useQuery({
    ...trpc.dispatch.zoneRoster.queryOptions({ zoneId: zoneId ?? "" }),
    enabled: Boolean(zoneId),
  });
  const assign = useMutation(trpc.dispatch.assign.mutationOptions());
  const reassign = useMutation(trpc.dispatch.reassign.mutationOptions());

  const [bookingId, setBookingId] = useState("");
  const [workerId, setWorkerId] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!zoneId) {
    return (
      <main className="portal">
        <h1>Dispatch</h1>
        <p role="alert">Your account isn&apos;t assigned to a zone yet. Contact an admin.</p>
      </main>
    );
  }

  const canDispatch = bookingId.trim() !== "" && workerId !== "" && !busy;

  async function run(action: "assign" | "reassign") {
    if (!canDispatch) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const mutation = action === "assign" ? assign : reassign;
      const job = await mutation.mutateAsync({ bookingId: bookingId.trim(), workerId });
      setResult(`Job ${job.id} is now ${job.status}, assigned to ${workerId}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not dispatch this booking.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="portal">
      <h1>Dispatch</h1>

      <label htmlFor="dispatch-booking">Booking id</label>
      <input id="dispatch-booking" value={bookingId} onChange={(e) => setBookingId(e.target.value)} />

      <label htmlFor="dispatch-worker">Worker</label>
      {roster.isLoading ? (
        <p role="status">Loading your zone&apos;s roster…</p>
      ) : roster.error ? (
        <p role="alert">Could not load the worker roster.</p>
      ) : (
        <select id="dispatch-worker" value={workerId} onChange={(e) => setWorkerId(e.target.value)}>
          <option value="">Choose a worker</option>
          {(roster.data ?? []).map((w) => (
            <option key={w.workerId} value={w.workerId}>
              {w.fullName}
            </option>
          ))}
        </select>
      )}

      {error ? <p role="alert">{error}</p> : null}
      {result ? <p role="status">{result}</p> : null}

      <Button type="button" disabled={!canDispatch} onClick={() => void run("assign")}>
        Assign
      </Button>
      <Button type="button" variant="ghost" disabled={!canDispatch} onClick={() => void run("reassign")}>
        Reassign
      </Button>
    </main>
  );
}
