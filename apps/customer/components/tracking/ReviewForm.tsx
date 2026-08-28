"use client";

import { useState } from "react";
import { Button } from "@sayyed/ui";
import { REVIEW_TAGS, type ReviewTag } from "@sayyed/types";

export interface ReviewFormProps {
  onSubmit: (input: { rating: number; tags: ReviewTag[]; comment?: string }) => Promise<unknown>;
}

/** Rate a completed booking (RATE-1). One submission — the parent hides
 *  this once `review.forBooking` returns a review. */
export function ReviewForm({ onSubmit }: ReviewFormProps) {
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<ReviewTag[]>([]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function toggleTag(tag: ReviewTag) {
    setTags((cur) => (cur.includes(tag) ? cur.filter((t) => t !== tag) : [...cur, tag]));
  }

  async function submit() {
    if (rating < 1) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ rating, tags, ...(comment.trim() ? { comment: comment.trim() } : {}) });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit your review. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return <p role="status">Thanks for the feedback!</p>;
  }

  return (
    <section aria-label="Rate your service" className="scc-review-form">
      <h2>How was it?</h2>
      <div role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onClick={() => setRating(n)}
          >
            {n <= rating ? "★" : "☆"}
          </button>
        ))}
      </div>

      <fieldset>
        <legend>What stood out?</legend>
        {REVIEW_TAGS.map((tag) => (
          <label key={tag}>
            <input type="checkbox" checked={tags.includes(tag)} onChange={() => toggleTag(tag)} />
            {tag.replace(/_/g, " ").toLowerCase()}
          </label>
        ))}
      </fieldset>

      <label htmlFor="review-comment">Anything else? (optional)</label>
      <textarea
        id="review-comment"
        value={comment}
        maxLength={2000}
        onChange={(e) => setComment(e.target.value)}
      />

      {error ? <p role="alert">{error}</p> : null}

      <Button type="button" onClick={() => void submit()} disabled={busy || rating < 1}>
        {busy ? "Submitting…" : "Submit review"}
      </Button>
    </section>
  );
}
