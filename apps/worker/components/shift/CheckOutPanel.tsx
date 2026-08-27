"use client";

import { useState } from "react";
import { Button } from "@sayyed/ui";
import { getTranslations } from "@/i18n";
import type { Geolocator, GeoPoint } from "../../lib/geolocation";

export interface CheckOutPanelProps {
  geolocator: Geolocator;
  onSubmit: (geo: GeoPoint) => Promise<void> | void;
}

/** Shown instead of `CheckInForm` while the worker has an open shift (WKR-1)
 *  — geofenced check-out against the same hub, decided entirely server-side
 *  in `shift.checkOut`. */
export function CheckOutPanel({ geolocator, onSubmit }: CheckOutPanelProps) {
  const t = getTranslations();
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleCheckOut() {
    setLocating(true);
    setError(null);
    let geo: GeoPoint;
    try {
      geo = await geolocator.getCurrentPosition();
    } catch (err) {
      setLocating(false);
      setError(err instanceof Error ? err.message : t("checkIn.locationError"));
      return;
    }
    setLocating(false);
    setSubmitting(true);
    try {
      await onSubmit(geo);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("checkIn.outOfRange"));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return <p role="status">{t("checkOut.success")}</p>;
  }

  const busy = locating || submitting;

  return (
    <div>
      <p>{t("checkIn.onShift")}</p>
      {error ? <p role="alert">{error}</p> : null}
      <Button type="button" onClick={() => void handleCheckOut()} disabled={busy}>
        {busy ? (locating ? t("checkOut.locating") : t("checkOut.submitting")) : t("checkOut.submit")}
      </Button>
    </div>
  );
}
