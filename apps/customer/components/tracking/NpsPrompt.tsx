"use client";

import { useState } from "react";
import { Button } from "@sayyed/ui";

export interface NpsPromptProps {
  onSubmit: (input: { score: number; comment?: string }) => Promise<unknown>;
}

const SCORES = Array.from({ length: 11 }, (_, n) => n);

/** "How likely are you to recommend us" (NPS-4). One submission — the
 *  parent hides this once `nps.forBooking` returns a response, same
 *  contract as `ReviewForm`/`TipPrompt`. */
export function NpsPrompt({ onSubmit }: NpsPromptProps) {
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    if (score == null) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ score, ...(comment.trim() ? { comment: comment.trim() } : {}) });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit your response. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return <p role="status">Thanks for the feedback!</p>;
  }

  return (
    <section aria-label="How likely are you to recommend us" className="scc-nps-prompt">
      <h2>How likely are you to recommend us to a friend?</h2>
      <div role="radiogroup" aria-label="Score, 0 to 10">
        {SCORES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={score === n}
            aria-label={String(n)}
            onClick={() => setScore(n)}
          >
            {n}
          </button>
        ))}
      </div>

      <label htmlFor="nps-comment">Anything else? (optional)</label>
      <textarea id="nps-comment" value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} />

      {error ? <p role="alert">{error}</p> : null}

      <Button type="button" onClick={() => void submit()} disabled={busy || score == null}>
        {busy ? "Submitting…" : "Submit"}
      </Button>
    </section>
  );
}
