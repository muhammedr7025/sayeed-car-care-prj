/**
 * Resolves a `PhotoAsset.storageKey` to a URL the client can load (TRK-2).
 *
 * **INF-7 gap**: real signed, time-limited GET URLs against S3/R2 don't
 * exist yet — no bucket/credentials are configured in this environment.
 * This placeholder returns a stable, deterministic URL shape so the API
 * contract (and every consumer of it — the tracking view today, MGR-3's QC
 * review later) is already correct; swapping in real signing only ever
 * touches this one function.
 */
export function toPhotoUrl(storageKey: string): string {
  return `https://storage.sayyedcarcare.example/${storageKey}`;
}
