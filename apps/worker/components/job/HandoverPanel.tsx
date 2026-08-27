"use client";

import { useState, type ChangeEvent } from "react";
import { Button } from "@sayyed/ui";
import { REQUIRED_AFTER_PHOTO_ANGLES, type BeforePhotoAngle, type JobStatus } from "@sayyed/types";
import { getTranslations } from "@/i18n";
import type { Hasher } from "../../lib/sha256";

type SignOffInput =
  | { method: "SIGNATURE"; storageKey: string }
  | { method: "OTP"; challengeId: string; code: string };

export interface HandoverApi {
  uploadAfterPhoto: (args: {
    angle: BeforePhotoAngle;
    storageKey: string;
    sha256: string;
    capturedAt: string;
  }) => Promise<{ capturedAngles: BeforePhotoAngle[]; complete: boolean }>;
  requestSignOffOtp: () => Promise<{ challengeId: string }>;
  signOff: (args: SignOffInput) => Promise<{ signedOffAt: string | null }>;
  complete: () => Promise<{ status: JobStatus }>;
}

export interface HandoverPanelProps {
  hasher: Hasher;
  api: HandoverApi;
  onCompleted: (status: JobStatus) => void;
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the selected file."));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Handover: mandatory after-photos + sign-off, then "Complete job" (JOB-5).
 * The button below is disabled client-side until both are done, but the
 * real enforcement is server-side in `job.complete` — this is UX only, the
 * same relationship as `JobActions`' before-photo gate.
 */
export function HandoverPanel({ hasher, api, onCompleted }: HandoverPanelProps) {
  const t = getTranslations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturedAngles, setCapturedAngles] = useState<BeforePhotoAngle[]>([]);
  const [signOffMethod, setSignOffMethod] = useState<"SIGNATURE" | "OTP" | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [signedOff, setSignedOff] = useState(false);

  const photosComplete = REQUIRED_AFTER_PHOTO_ANGLES.every((angle) => capturedAngles.includes(angle));

  async function handlePhotoChange(angle: BeforePhotoAngle, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const sha256 = await hasher.sha256Hex(await readFileAsArrayBuffer(file));
      const result = await api.uploadAfterPhoto({
        angle,
        storageKey: `photos/${Date.now()}-after-${angle}-${file.name}`,
        sha256,
        capturedAt: new Date().toISOString(),
      });
      setCapturedAngles(result.capturedAngles);
    } catch {
      setError(t("job.uploadError"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignatureFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await api.signOff({ method: "SIGNATURE", storageKey: `signatures/${Date.now()}-${file.name}` });
      setSignedOff(true);
    } catch {
      setError(t("job.signOffError"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOtp() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.requestSignOffOtp();
      setChallengeId(result.challengeId);
    } catch {
      setError(t("job.signOffError"));
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp() {
    if (!challengeId) return;
    setBusy(true);
    setError(null);
    try {
      await api.signOff({ method: "OTP", challengeId, code });
      setSignedOff(true);
    } catch {
      setError(t("job.signOffError"));
    } finally {
      setBusy(false);
    }
  }

  async function handleComplete() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.complete();
      onCompleted(result.status);
    } catch {
      setError(t("job.completeError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {error ? <p role="alert">{error}</p> : null}

      <h2>{t("job.afterPhotos")}</h2>
      {!photosComplete ? <p>{t("job.afterPhotosIncomplete")}</p> : null}
      <ul>
        {REQUIRED_AFTER_PHOTO_ANGLES.map((angle) => {
          const done = capturedAngles.includes(angle);
          return (
            <li key={angle}>
              <label htmlFor={`after-photo-${angle}`}>{angle}</label>
              {done ? (
                <span>{t("job.photoCaptured")}</span>
              ) : (
                <input
                  id={`after-photo-${angle}`}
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

      <h2>{t("job.signOff")}</h2>
      {signedOff ? (
        <p>{t("job.signOffComplete")}</p>
      ) : (
        <div>
          {signOffMethod === null ? (
            <>
              <Button type="button" onClick={() => setSignOffMethod("SIGNATURE")} disabled={busy}>
                {t("job.signOffSignature")}
              </Button>
              <Button type="button" onClick={() => setSignOffMethod("OTP")} disabled={busy}>
                {t("job.signOffOtp")}
              </Button>
            </>
          ) : null}

          {signOffMethod === "SIGNATURE" ? (
            <div>
              <label htmlFor="signature-file">{t("job.signOffUploadSignature")}</label>
              <input
                id="signature-file"
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(event) => void handleSignatureFile(event)}
              />
            </div>
          ) : null}

          {signOffMethod === "OTP" ? (
            <div>
              {challengeId === null ? (
                <Button type="button" onClick={() => void handleSendOtp()} disabled={busy}>
                  {busy ? t("job.signOffSendingOtp") : t("job.signOffSendOtp")}
                </Button>
              ) : (
                <>
                  <p>{t("job.signOffOtpSent")}</p>
                  <label htmlFor="signoff-otp-code">{t("job.signOffCodeLabel")}</label>
                  <input
                    id="signoff-otp-code"
                    type="text"
                    inputMode="numeric"
                    value={code}
                    disabled={busy}
                    onChange={(event) => setCode(event.target.value)}
                  />
                  <Button type="button" onClick={() => void handleVerifyOtp()} disabled={busy || code.length === 0}>
                    {busy ? t("job.signOffVerifying") : t("job.signOffVerify")}
                  </Button>
                </>
              )}
            </div>
          ) : null}
        </div>
      )}

      <Button type="button" onClick={() => void handleComplete()} disabled={busy || !photosComplete || !signedOff}>
        {busy ? t("job.completingJob") : t("job.complete")}
      </Button>
    </div>
  );
}
