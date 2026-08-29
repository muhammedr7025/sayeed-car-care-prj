"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@sayyed/ui";
import { getTranslations } from "@/i18n";
import type { Geolocator, GeoPoint } from "../../lib/geolocation";
import type { Hasher } from "../../lib/sha256";

export interface CheckInValues {
  hubId: string;
  geo: GeoPoint;
  selfieFile: File;
  selfieSha256: string;
}

export interface CheckInFormProps {
  geolocator: Geolocator;
  hasher: Hasher;
  onSubmit: (values: CheckInValues) => Promise<void> | void;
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

/**
 * Geofenced daily shift check-in (PRD §9.1; WKR-1). The hub id is a manual
 * field for now (an admin-assigned default is ADM-4's job); location comes
 * from `geolocator` (injectable — see `lib/geolocation.ts`); the selfie is
 * hashed client-side (real sha256 via the injected `hasher`, same pattern
 * as `JobActions`/`VehicleList`) — the parent client component requests a
 * signed upload URL and performs the real upload (`INF-7`) before calling
 * `shift.checkIn` with the real storage key. The actual geofence check
 * happens server-side in `shift.checkIn` — this form never decides
 * "close enough" itself.
 */
export function CheckInForm({ geolocator, hasher, onSubmit }: CheckInFormProps) {
  const t = getTranslations();
  const [hubId, setHubId] = useState("");
  const [geo, setGeo] = useState<GeoPoint | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [selfieSha256, setSelfieSha256] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [hashingSelfie, setHashingSelfie] = useState(false);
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

  async function handleSelfieChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setHashingSelfie(true);
    setError(null);
    try {
      const sha256 = await hasher.sha256Hex(await readFileAsArrayBuffer(file));
      setSelfieFile(file);
      setSelfieSha256(sha256);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("checkIn.outOfRange"));
    } finally {
      setHashingSelfie(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hubId || !geo || !selfieFile || !selfieSha256 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ hubId, geo, selfieFile, selfieSha256 });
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
          <input
            id="wk-selfie"
            type="file"
            accept="image/*"
            capture="user"
            disabled={hashingSelfie}
            onChange={(event) => void handleSelfieChange(event)}
          />
        </>
      ) : null}

      <Button type="submit" disabled={submitting || hashingSelfie || !hubId || !geo || !selfieFile || !selfieSha256}>
        {submitting ? t("checkIn.submitting") : t("checkIn.submit")}
      </Button>
    </form>
  );
}
