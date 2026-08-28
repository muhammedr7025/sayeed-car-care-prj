"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";

export interface VehicleHistoryProps {
  vehicleId: string;
  label: string;
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
const onDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Per-vehicle service-history timeline + "next service due" (HIST-1). Collapsed
 *  by default; the query only runs once expanded so the garage list stays cheap. */
export function VehicleHistory({ vehicleId, label }: VehicleHistoryProps) {
  const trpc = useTRPC();
  const [open, setOpen] = useState(false);
  const history = useQuery({
    ...trpc.vehicle.history.queryOptions({ vehicleId }),
    enabled: open,
  });

  return (
    <section className="scc-vehicle-history" aria-label={`Service history for ${label}`}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "Hide service history" : "Show service history"}
      </button>

      {open ? (
        history.isLoading ? (
          <p role="status">Loading service history…</p>
        ) : history.error ? (
          <p role="alert">Could not load service history. Please try again.</p>
        ) : history.data ? (
          <>
            <p className="scc-next-due">
              {history.data.timeline.length === 0
                ? "No services yet — book your first detailing."
                : history.data.isDue
                  ? "Service due now."
                  : `Next service in about ${history.data.daysUntilDue} day${history.data.daysUntilDue === 1 ? "" : "s"}${history.data.nextServiceDue ? ` (${onDate(history.data.nextServiceDue)})` : ""}.`}
            </p>

            {history.data.timeline.length > 0 ? (
              <ol>
                {history.data.timeline.map((entry) => (
                  <li key={entry.bookingId}>
                    <strong>{entry.serviceName}</strong> · {onDate(entry.completedAtIso)} ·{" "}
                    {rupees(entry.totalPaise)}
                    {entry.invoiceNumber ? ` · invoice ${entry.invoiceNumber}` : ""}
                  </li>
                ))}
              </ol>
            ) : null}
          </>
        ) : null
      ) : null}
    </section>
  );
}
