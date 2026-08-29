"use client";

import { useState } from "react";
import { Button } from "@sayyed/ui";

export interface ClaimPromptProps {
  /** `null` until a claim exists on this booking; once set, its status is shown instead of the form. */
  claim: { status: string } | null;
  onSubmit: (input: { description: string }) => Promise<unknown>;
}

/** "Report an issue" on a completed booking (CLAIM-6) — evidence is the
 *  job's existing before/after photo set (checked server-side); this form
 *  only collects the free-text description. Once a claim is active, its
 *  status is shown instead of the form, same contract as `ReviewForm`/`TipPrompt`. */
export function ClaimPrompt({ claim, onSubmit }: ClaimPromptProps) {
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (claim) {
    return (
      <section aria-label="Damage claim status" className="scc-claim-prompt">
        <h2>Damage claim</h2>
        <p role="status">Your claim is {claim.status.replace("_", " ").toLowerCase()}.</p>
      </section>
    );
  }

  async function submit() {
    if (!description.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ description: description.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit your claim. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Report an issue" className="scc-claim-prompt">
      <h2>Report an issue with this service</h2>
      <label htmlFor="claim-description">What happened?</label>
      <textarea
        id="claim-description"
        value={description}
        maxLength={2000}
        onChange={(e) => setDescription(e.target.value)}
      />

      {error ? <p role="alert">{error}</p> : null}

      <Button type="button" onClick={() => void submit()} disabled={busy || !description.trim()}>
        {busy ? "Submitting…" : "Report an issue"}
      </Button>
    </section>
  );
}
