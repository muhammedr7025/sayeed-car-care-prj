"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@sayyed/ui";

export interface QuickAddressFormValues {
  line: string;
  pincode: string;
  geo: { lat: number; lng: number };
}

export interface QuickAddressFormProps {
  onSubmit: (values: QuickAddressFormValues) => Promise<void> | void;
}

/**
 * Manual-entry address form (line/pincode/lat/lng) — a temporary stand-in for
 * LOC-3's Places-driven `AddressForm` until `INF-5` (a live Google Maps key)
 * is available. Feeds the same `address.create` mutation, so it's replaced by
 * the full flow with no API changes once that lands.
 */
export function QuickAddressForm({ onSubmit }: QuickAddressFormProps) {
  const [line, setLine] = useState("");
  const [pincode, setPincode] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const latNumber = Number(lat);
  const lngNumber = Number(lng);
  const canSubmit =
    line.trim() !== "" &&
    /^\d{6}$/.test(pincode) &&
    lat !== "" &&
    lng !== "" &&
    Number.isFinite(latNumber) &&
    Number.isFinite(lngNumber) &&
    !busy;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ line: line.trim(), pincode, geo: { lat: latNumber, lng: lngNumber } });
      setLine("");
      setPincode("");
      setLat("");
      setLng("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this address. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <p>Enter your address for now — search-as-you-type arrives with Google Places.</p>

      <label htmlFor="qa-line">Address line</label>
      <input id="qa-line" value={line} onChange={(event) => setLine(event.target.value)} />

      <label htmlFor="qa-pincode">Pincode</label>
      <input
        id="qa-pincode"
        inputMode="numeric"
        value={pincode}
        onChange={(event) => setPincode(event.target.value.replace(/\D/g, "").slice(0, 6))}
      />

      <label htmlFor="qa-lat">Latitude</label>
      <input id="qa-lat" inputMode="decimal" value={lat} onChange={(event) => setLat(event.target.value)} />

      <label htmlFor="qa-lng">Longitude</label>
      <input id="qa-lng" inputMode="decimal" value={lng} onChange={(event) => setLng(event.target.value)} />

      {error ? <p role="alert">{error}</p> : null}

      <Button type="submit" disabled={!canSubmit}>
        {busy ? "Saving…" : "Save address"}
      </Button>
    </form>
  );
}
