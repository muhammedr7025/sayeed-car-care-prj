"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@sayyed/ui";
import { getTranslations } from "@/i18n";
import type { Geolocator, GeoPoint } from "../../lib/geolocation";

export interface CheckInValues {
  hubId: string;
  geo: GeoPoint;
  selfieStorageKey: string;
}

export interface CheckInFormProps {
  geolocator: Geolocator;
  onSubmit: (values: CheckInValues) => Promise<void> | void;
}

/**
 * Geofenced daily shift check-in (PRD §9.1; WKR-1). The hub id is a manual
 * field for now (an admin-assigned default is ADM-4's job); location comes
 * from `geolocator` (injectable — see `lib/geolocation.ts`); the selfie is
 * turned into a storage key placeholder here — a real signed upload
 * (`INF-7`) replaces this with the returned key, same pattern as
 * `Vehicle.photoStorageKeys`. The actual geofence check happens server-side
 * in `shift.checkIn` — this form never decides "close enough" itself.
 */
export function CheckInForm({ geolocator, onSubmit }: CheckInFormProps) {
  const t = getTranslations();
  const [hubId, setHubId] = useState("");
  const [geo, setGeo] = useState<GeoPoint | null>(null);
  const [selfieStorageKey, setSelfieStorageKey] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleLocate() {
    setLocating(true);
    setError(null);
    try {
      setGeo(await geolocator.getCurrentPosition());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("checkIn.locationError"));
    } finally {
      setLocating(false);
    }
  }

  function handleSelfieChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setSelfieStorageKey(`selfies/${Date.now()}-${file.name}`);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hubId || !geo || !selfieStorageKey || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ hubId, geo, selfieStorageKey });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("checkIn.outOfRange"));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return <p role="status">{t("checkIn.success")}</p>;
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h1>{t("checkIn.title")}</h1>
      <p>{t("checkIn.subtitle")}</p>
      {error ? <p role="alert">{error}</p> : null}

      <label htmlFor="wk-hub">{t("checkIn.hubLabel")}</label>
      <input id="wk-hub" value={hubId} onChange={(event) => setHubId(event.target.value)} />

      <Button type="button" onClick={() => void handleLocate()} disabled={locating}>
        {locating ? t("checkIn.locating") : t("checkIn.locate")}
      </Button>

      {geo ? (
        <>
          <label htmlFor="wk-selfie">{t("checkIn.selfieLabel")}</label>
          <input id="wk-selfie" type="file" accept="image/*" capture="user" onChange={handleSelfieChange} />
        </>
      ) : null}

      <Button type="submit" disabled={submitting || !hubId || !geo || !selfieStorageKey}>
        {submitting ? t("checkIn.submitting") : t("checkIn.submit")}
      </Button>
    </form>
  );
}
