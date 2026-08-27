import type { PhotoAsset } from "../entities/booking";
import type { BeforePhotoAngle } from "../domain";

export interface NewPhotoAsset {
  jobId: string;
  kind: "BEFORE" | "AFTER";
  angle: BeforePhotoAngle;
  /** Storage key, not the image itself — the real upload is `INF-7`, same
   *  pattern as `Vehicle.photoStorageKeys`/`Shift.selfieStorageKey`. */
  storageKey: string;
  sha256: string;
  capturedAt: string;
}

export interface PhotoRepo {
  /**
   * Persists a photo. Idempotent on `(jobId, sha256)` (JOB-3) — a retried
   * upload of the same bytes returns the existing row instead of creating a
   * duplicate; the DB-level `@@unique([jobId, sha256])` constraint is the
   * actual guarantee, this is just the repo contract for it.
   */
  addPhoto(input: NewPhotoAsset): Promise<PhotoAsset>;
  /**
   * The distinct angles already captured for this job/kind — computed
   * entirely from what's persisted, never from client input (non-negotiable
   * #2: there is no "photosComplete" flag anywhere in this port or the
   * router that calls it).
   */
  capturedAngles(jobId: string, kind: "BEFORE" | "AFTER"): Promise<BeforePhotoAngle[]>;
  /** Every persisted photo of `kind` for a job, in capture order (TRK-2) —
   *  the customer tracking view's before/after gallery source. */
  listByJob(jobId: string, kind: "BEFORE" | "AFTER"): Promise<PhotoAsset[]>;
}
