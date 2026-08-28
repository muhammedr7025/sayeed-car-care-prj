"use client";

import { useState, type ChangeEvent } from "react";
import { Button } from "@sayyed/ui";
import { REQUIRED_BEFORE_PHOTO_ANGLES, type BeforePhotoAngle, type JobStatus } from "@sayyed/types";
import { getTranslations } from "@/i18n";
import type { Geolocator, GeoPoint } from "../../lib/geolocation";
import type { Hasher } from "../../lib/sha256";
import { ChecklistPanel, type ChecklistApi } from "./ChecklistPanel";
import { ConsumablePanel, type ConsumableApi } from "./ConsumablePanel";
import { RaiseAdditionalWorkPanel, type RaiseAdditionalWorkApi } from "./RaiseAdditionalWorkPanel";
import { HandoverPanel, type HandoverApi } from "./HandoverPanel";

export interface JobActionsApi {
  startNavigation: () => Promise<{ status: JobStatus }>;
  arrive: (geo: GeoPoint) => Promise<{ status: JobStatus }>;
  uploadBeforePhoto: (args: {
    angle: BeforePhotoAngle;
    storageKey: string;
    sha256: string;
    capturedAt: string;
  }) => Promise<{ capturedAngles: BeforePhotoAngle[]; complete: boolean }>;
  startWork: () => Promise<{ status: JobStatus }>;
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

export interface JobActionsProps {
  status: JobStatus;
  geolocator: Geolocator;
  hasher: Hasher;
  api: JobActionsApi;
  onStatusChanged: (status: JobStatus) => void;
  /** Only needed once the job reaches `IN_PROGRESS`/`ADDITIONAL_WORK`
   *  (JOB-4) — the checklist's own timer start and API. */
  startedAt?: string;
  checklistApi?: ChecklistApi;
  /** Only needed once the job reaches `IN_PROGRESS`/`ADDITIONAL_WORK`
   *  (JOB-5) — after-photos, sign-off, and "Complete job". */
  handoverApi?: HandoverApi;
  /** Only needed once the job reaches `IN_PROGRESS`/`ADDITIONAL_WORK`
   *  (WKR-2) — the consumable-usage log. */
  consumableApi?: ConsumableApi;
  /** Only needed while `IN_PROGRESS` (AWR-1/ADM-3) — pitching extra work.
   *  Not offered once already `ADDITIONAL_WORK`: the job is paused waiting
   *  on the customer's answer to the last request. */
  raiseAdditionalWorkApi?: RaiseAdditionalWorkApi;
}

/**
 * The worker-facing job-execution actions (PRD §9.2; JOB-2/JOB-3), one per
 * status: Start navigation (ASSIGNED), Mark arrived (EN_ROUTE, geofenced
 * server-side), then guided before-photo capture (ARRIVED) before "Start
 * job" — which the server rejects until every required angle is actually
 * persisted, not merely captured client-side (non-negotiable #2). Later
 * statuses (checklist, completion) are JOB-4/JOB-5, out of scope here.
 */
export function JobActions({
  status,
  geolocator,
  hasher,
  api,
  onStatusChanged,
  startedAt,
  checklistApi,
  handoverApi,
  consumableApi,
  raiseAdditionalWorkApi,
}: JobActionsProps) {
  const t = getTranslations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturedAngles, setCapturedAngles] = useState<BeforePhotoAngle[]>([]);

  async function handleStartNavigation() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.startNavigation();
      onStatusChanged(result.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("job.navigationError"));
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkArrived() {
    setBusy(true);
    setError(null);
    try {
      const geo = await geolocator.getCurrentPosition();
      const result = await api.arrive(geo);
      onStatusChanged(result.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("job.arriveError"));
    } finally {
      setBusy(false);
    }
  }

  async function handlePhotoChange(angle: BeforePhotoAngle, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const sha256 = await hasher.sha256Hex(await readFileAsArrayBuffer(file));
      const result = await api.uploadBeforePhoto({
        angle,
        storageKey: `photos/${Date.now()}-${angle}-${file.name}`,
        sha256,
        capturedAt: new Date().toISOString(),
      });
      setCapturedAngles(result.capturedAngles);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("job.uploadError"));
    } finally {
      setBusy(false);
    }
  }

  async function handleStartWork() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.startWork();
      onStatusChanged(result.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("job.startWorkError"));
    } finally {
      setBusy(false);
    }
  }

  const complete = REQUIRED_BEFORE_PHOTO_ANGLES.every((angle) => capturedAngles.includes(angle));

  return (
    <div>
      {error ? <p role="alert">{error}</p> : null}

      {status === "ASSIGNED" ? (
        <Button type="button" onClick={() => void handleStartNavigation()} disabled={busy}>
          {busy ? t("job.startingNavigation") : t("job.startNavigation")}
        </Button>
      ) : null}

      {status === "EN_ROUTE" ? (
        <Button type="button" onClick={() => void handleMarkArrived()} disabled={busy}>
          {busy ? t("job.markingArrived") : t("job.markArrived")}
        </Button>
      ) : null}

      {status === "ARRIVED" ? (
        <div>
          <h2>{t("job.beforePhotos")}</h2>
          {!complete ? <p>{t("job.beforePhotosIncomplete")}</p> : null}
          <ul>
            {REQUIRED_BEFORE_PHOTO_ANGLES.map((angle) => {
              const done = capturedAngles.includes(angle);
              return (
                <li key={angle}>
                  <label htmlFor={`photo-${angle}`}>{angle}</label>
                  {done ? (
                    <span>{t("job.photoCaptured")}</span>
                  ) : (
                    <input
                      id={`photo-${angle}`}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={busy}
                      onChange={(event) => void handlePhotoChange(angle, event)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <Button type="button" onClick={() => void handleStartWork()} disabled={busy || !complete}>
            {busy ? t("job.startingJob") : t("job.startJob")}
          </Button>
        </div>
      ) : null}

      {(status === "IN_PROGRESS" || status === "ADDITIONAL_WORK") && startedAt && checklistApi ? (
        <ChecklistPanel startedAt={startedAt} api={checklistApi} />
      ) : null}

      {(status === "IN_PROGRESS" || status === "ADDITIONAL_WORK") && consumableApi ? (
        <ConsumablePanel api={consumableApi} />
      ) : null}

      {status === "IN_PROGRESS" && raiseAdditionalWorkApi ? (
        <RaiseAdditionalWorkPanel api={raiseAdditionalWorkApi} />
      ) : null}

      {(status === "IN_PROGRESS" || status === "ADDITIONAL_WORK") && handoverApi ? (
        <HandoverPanel hasher={hasher} api={handoverApi} onCompleted={onStatusChanged} />
      ) : null}
    </div>
  );
}
