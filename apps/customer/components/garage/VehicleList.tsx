"use client";

import { useState } from "react";
import type { Vehicle } from "@sayyed/types";
import { Card, Button } from "@sayyed/ui";

export interface VehicleListProps {
  vehicles: Vehicle[];
  onRemove: (id: string) => Promise<void> | void;
}

/** The customer garage list (PRD §8.1). Remove is a two-step confirm. */
export function VehicleList({ vehicles, onRemove }: VehicleListProps) {
  if (vehicles.length === 0) {
    return <p>Your garage is empty. Add your first vehicle above.</p>;
  }
  return (
    <ul aria-label="Your vehicles" className="scc-vehicle-list">
      {vehicles.map((vehicle) => (
        <li key={vehicle.id}>
          <VehicleRow vehicle={vehicle} onRemove={onRemove} />
        </li>
      ))}
    </ul>
  );
}

function VehicleRow({
  vehicle,
  onRemove,
}: {
  vehicle: Vehicle;
  onRemove: (id: string) => Promise<void> | void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const title = [vehicle.make, vehicle.model, vehicle.variant].filter(Boolean).join(" ");

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await onRemove(vehicle.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the vehicle.");
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <Card>
      <p>
        <strong>{title}</strong> · {vehicle.segment}
        {vehicle.plate ? ` · ${vehicle.plate}` : ""}
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {confirming ? (
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={busy} onClick={remove}>
            {busy ? "Removing…" : "Confirm remove"}
          </Button>
        </>
      ) : (
        <Button type="button" variant="ghost" onClick={() => setConfirming(true)}>
          Remove
        </Button>
      )}
    </Card>
  );
}
