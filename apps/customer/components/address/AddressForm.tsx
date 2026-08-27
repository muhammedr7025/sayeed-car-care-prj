"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@sayyed/ui";
import type { Society } from "@sayyed/types";

export interface PlaceSuggestion {
  id: string;
  description: string;
}

export interface GeocodedPlace {
  line: string;
  pincode: string;
  geo: { lat: number; lng: number };
  /** Locality hint used only to look up nearby partnered societies for the
   *  streamlined flow — the authoritative zone match still happens
   *  server-side in `address.create` (PRD §8.2). */
  zoneHint?: string;
  /** Set when the geocoded place *is* a partnered society (LOC-3's
   *  society-search path) — preselects it in the society dropdown below so
   *  the customer isn't asked to pick the same thing they just searched
   *  for twice. */
  societyId?: string;
}

export interface CreateAddressInput {
  line: string;
  pincode: string;
  geo: { lat: number; lng: number };
  societyId?: string;
  towerOrBlock?: string;
  flatOrUnit?: string;
  parkingSlot?: string;
}

export interface AddressFormApi {
  searchPlaces: (query: string) => Promise<PlaceSuggestion[]>;
  geocodePlace: (placeId: string) => Promise<GeocodedPlace>;
  listSocieties: (zoneHint: string) => Promise<Society[]>;
  createAddress: (input: CreateAddressInput) => Promise<{ serviceable: boolean }>;
}

export interface AddressFormProps {
  api: AddressFormApi;
}

type Step = "search" | "confirm" | "done";

/** Places autocomplete → pinned location → optional society selector → save
 *  (PRD §8.2). Places/geocoding are mocked through `api` (no live Maps key
 *  yet, INF-5) so this is fully unit-testable. Selecting a partnered society
 *  reveals tower/flat/parking fields and read-only gate-access info — gate
 *  contact is always the Society's proxy token/name, never a raw phone
 *  (non-negotiable #5). */
export function AddressForm({ api }: AddressFormProps) {
  const [step, setStep] = useState<Step>("search");
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [place, setPlace] = useState<GeocodedPlace | null>(null);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [societyId, setSocietyId] = useState("");
  const [towerOrBlock, setTowerOrBlock] = useState("");
  const [flatOrUnit, setFlatOrUnit] = useState("");
  const [parkingSlot, setParkingSlot] = useState("");
  const [result, setResult] = useState<{ serviceable: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSociety = societies.find((s) => s.id === societyId) ?? null;

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      setSuggestions(await api.searchPlaces(query.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not search for that address. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectSuggestion(suggestion: PlaceSuggestion) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const geocoded = await api.geocodePlace(suggestion.id);
      setPlace(geocoded);
      setSocieties(geocoded.zoneHint ? await api.listSocieties(geocoded.zoneHint) : []);
      setSocietyId(geocoded.societyId ?? "");
      setStep("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pin that address. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    if (!place || busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api.createAddress({
        line: place.line,
        pincode: place.pincode,
        geo: place.geo,
        ...(societyId ? { societyId } : {}),
        ...(towerOrBlock.trim() ? { towerOrBlock: towerOrBlock.trim() } : {}),
        ...(flatOrUnit.trim() ? { flatOrUnit: flatOrUnit.trim() } : {}),
        ...(parkingSlot.trim() ? { parkingSlot: parkingSlot.trim() } : {}),
      });
      setResult(saved);
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this address. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "done" && result) {
    return result.serviceable ? (
      <p role="status">We are live in your area — this address has been saved.</p>
    ) : (
      <p role="status">
        We are not live in your area yet. We have added you to the waitlist and will notify you the moment we
        launch.
      </p>
    );
  }

  return (
    <div className="scc-address-form">
      {error ? <p role="alert">{error}</p> : null}

      {step === "search" ? (
        <form onSubmit={handleSearch}>
          <label htmlFor="address-search">Search for your address</label>
          <input
            id="address-search"
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Society, street, or landmark"
          />
          <Button type="submit" disabled={!query.trim() || busy}>
            {busy ? "Searching…" : "Search"}
          </Button>

          {suggestions.length > 0 ? (
            <ul aria-label="Address suggestions">
              {suggestions.map((suggestion) => (
                <li key={suggestion.id}>
                  <button type="button" onClick={() => handleSelectSuggestion(suggestion)} disabled={busy}>
                    {suggestion.description}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </form>
      ) : null}

      {step === "confirm" && place ? (
        <div>
          <div role="img" aria-label={`Pinned location at ${place.geo.lat}, ${place.geo.lng}`}>
            📍 {place.line}
          </div>
          <p>{place.pincode}</p>

          {societies.length > 0 ? (
            <div>
              <label htmlFor="address-society">Is this in one of our partnered societies?</label>
              <select id="address-society" value={societyId} onChange={(event) => setSocietyId(event.target.value)}>
                <option value="">Not listed / not applicable</option>
                {societies.map((society) => (
                  <option key={society.id} value={society.id}>
                    {society.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {selectedSociety ? (
            <div>
              <label htmlFor="address-tower">Tower / Block</label>
              <input
                id="address-tower"
                value={towerOrBlock}
                onChange={(event) => setTowerOrBlock(event.target.value)}
              />

              <label htmlFor="address-flat">Flat / Unit</label>
              <input id="address-flat" value={flatOrUnit} onChange={(event) => setFlatOrUnit(event.target.value)} />

              <label htmlFor="address-parking">Parking slot (optional)</label>
              <input
                id="address-parking"
                value={parkingSlot}
                onChange={(event) => setParkingSlot(event.target.value)}
              />

              {selectedSociety.accessProtocol ? <p>Gate access: {selectedSociety.accessProtocol}</p> : null}
              {selectedSociety.gateContactName ? <p>Gate contact: {selectedSociety.gateContactName}</p> : null}
            </div>
          ) : null}

          <Button type="button" onClick={handleConfirm} disabled={busy}>
            {busy ? "Saving…" : "Save address"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
