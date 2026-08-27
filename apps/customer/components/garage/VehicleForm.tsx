"use client";

import { useState, type FormEvent } from "react";
import { VEHICLE_SEGMENTS, FUEL_TYPES, type VehicleSegment, type FuelType } from "@sayyed/types";
import { Button } from "@sayyed/ui";
import { VEHICLE_MAKES, modelsForMake } from "./vehicle-catalog";

export interface VehicleFormValues {
  segment: VehicleSegment;
  make: string;
  model: string;
  variant?: string;
  year?: number;
  plate?: string;
  fuelType?: FuelType;
  photoStorageKeys: string[];
}

export interface VehicleFormProps {
  onSubmit: (values: VehicleFormValues) => Promise<void> | void;
}

/** Add a vehicle to the garage (PRD §8.1). Presentational — the container wires
 *  `onSubmit` to `vehicle.add`. Make/model stay free text (an uncommon car
 *  must still be addable) but are backed by a searchable `<datalist>` of
 *  common makes/models — the model list narrows to the typed make. */
export function VehicleForm({ onSubmit }: VehicleFormProps) {
  const [segment, setSegment] = useState<VehicleSegment>("SEDAN");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [variant, setVariant] = useState("");
  const [year, setYear] = useState("");
  const [plate, setPlate] = useState("");
  const [fuelType, setFuelType] = useState<FuelType | "">("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const yearNumber = year === "" ? undefined : Number(year);
  const yearValid =
    yearNumber === undefined ||
    (Number.isInteger(yearNumber) && yearNumber >= 1980 && yearNumber <= 2100);
  const plateValid = plate === "" || /^[A-Z0-9 -]{4,16}$/.test(plate);
  const canSubmit =
    make.trim() !== "" && model.trim() !== "" && yearValid && plateValid && !submitting;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        segment,
        make: make.trim(),
        model: model.trim(),
        variant: variant.trim() || undefined,
        year: yearNumber,
        plate: plate.trim() || undefined,
        fuelType: fuelType || undefined,
        photoStorageKeys: [],
      });
      setMake("");
      setModel("");
      setVariant("");
      setYear("");
      setPlate("");
      setFuelType("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the vehicle. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor="v-segment">Segment</label>
      <select
        id="v-segment"
        value={segment}
        onChange={(event) => setSegment(event.target.value as VehicleSegment)}
      >
        {VEHICLE_SEGMENTS.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>

      <label htmlFor="v-make">Make</label>
      <input id="v-make" list="v-make-options" value={make} onChange={(event) => setMake(event.target.value)} />
      <datalist id="v-make-options">
        {VEHICLE_MAKES.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>

      <label htmlFor="v-model">Model</label>
      <input id="v-model" list="v-model-options" value={model} onChange={(event) => setModel(event.target.value)} />
      <datalist id="v-model-options">
        {modelsForMake(make).map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>

      <label htmlFor="v-variant">Variant (optional)</label>
      <input id="v-variant" value={variant} onChange={(event) => setVariant(event.target.value)} />

      <label htmlFor="v-year">Year (optional)</label>
      <input
        id="v-year"
        inputMode="numeric"
        value={year}
        aria-invalid={!yearValid || undefined}
        aria-describedby={yearValid ? undefined : "v-year-error"}
        onChange={(event) => setYear(event.target.value.replace(/\D/g, "").slice(0, 4))}
      />
      {yearValid ? null : (
        <p id="v-year-error" role="alert">
          Enter a year between 1980 and 2100
        </p>
      )}

      <label htmlFor="v-plate">Number plate (optional)</label>
      <input
        id="v-plate"
        value={plate}
        aria-invalid={!plateValid || undefined}
        aria-describedby={plateValid ? undefined : "v-plate-error"}
        onChange={(event) => setPlate(event.target.value.toUpperCase().slice(0, 16))}
      />
      {plateValid ? null : (
        <p id="v-plate-error" role="alert">
          Enter a valid number plate
        </p>
      )}

      <label htmlFor="v-fuel">Fuel type (optional)</label>
      <select
        id="v-fuel"
        value={fuelType}
        onChange={(event) => setFuelType(event.target.value as FuelType | "")}
      >
        <option value="">Not specified</option>
        {FUEL_TYPES.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>

      {error ? <p role="alert">{error}</p> : null}

      <Button type="submit" disabled={!canSubmit}>
        {submitting ? "Adding…" : "Add vehicle"}
      </Button>
    </form>
  );
}
