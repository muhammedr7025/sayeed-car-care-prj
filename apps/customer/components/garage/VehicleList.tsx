"use client";

import { useState, type ChangeEvent } from "react";
import type { Vehicle } from "@sayyed/types";
import { Card, Button } from "@sayyed/ui";
import type { Hasher } from "../../lib/sha256";

export interface VehicleListProps {
  vehicles: Vehicle[];
  onRemove: (id: string) => Promise<void> | void;
  hasher: Hasher;
  onAddPhoto: (vehicleId: string, storageKey: string) => Promise<void> | void;
}

/** `File.arrayBuffer()` isn't implemented everywhere (notably some jsdom
 *  versions) — `FileReader` is the traditionally portable way to read one. */
function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the selected file."));
    reader.readAsArrayBuffer(file);
  });
}

/** The customer garage list (PRD §8.1). Remove is a two-step confirm; photo
 *  upload (VEH-1) is one file input per vehicle, capped at 6 photos. */
export function VehicleList({ vehicles, onRemove, hasher, onAddPhoto }: VehicleListProps) {
  if (vehicles.length === 0) {
    return <p>Your garage is empty. Add your first vehicle above.</p>;
  }
  return (
    <ul aria-label="Your vehicles" className="scc-vehicle-list">
      {vehicles.map((vehicle) => (
        <li key={vehicle.id}>
          <VehicleRow vehicle={vehicle} onRemove={onRemove} hasher={hasher} onAddPhoto={onAddPhoto} />
        </li>
      ))}
    </ul>
  );
}

const MAX_PHOTOS_PER_VEHICLE = 6;

function VehicleRow({
  vehicle,
  onRemove,
  hasher,
  onAddPhoto,
}: {
  vehicle: Vehicle;
  onRemove: (id: string) => Promise<void> | void;
  hasher: Hasher;
  onAddPhoto: (vehicleId: string, storageKey: string) => Promise<void> | void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const title = [vehicle.make, vehicle.model, vehicle.variant].filter(Boolean).join(" ");
  const photoCount = vehicle.photoStorageKeys.length;
  const atPhotoCap = photoCount >= MAX_PHOTOS_PER_VEHICLE;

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

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const sha256 = await hasher.sha256Hex(await readFileAsArrayBuffer(file));
      await onAddPhoto(vehicle.id, `vehicles/${vehicle.id}/${sha256}-${file.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload that photo.");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  return (
    <Card>
      <p>
        <strong>{title}</strong> · {vehicle.segment}
        {vehicle.plate ? ` · ${vehicle.plate}` : ""}
      </p>
      <p>
        {photoCount} of {MAX_PHOTOS_PER_VEHICLE} photos
      </p>
      {error ? <p role="alert">{error}</p> : null}
      <label htmlFor={`vehicle-photo-${vehicle.id}`}>Add photo</label>
      <input
        id={`vehicle-photo-${vehicle.id}`}
        type="file"
        accept="image/*"
        disabled={busy || atPhotoCap}
        onChange={(event) => void handlePhotoChange(event)}
      />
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
