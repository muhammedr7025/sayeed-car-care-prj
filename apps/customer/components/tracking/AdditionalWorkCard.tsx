"use client";

import { useState } from "react";
import { Button } from "@sayyed/ui";
import type { AdditionalWorkRequest } from "@sayyed/types";

export interface AdditionalWorkCardProps {
  request: AdditionalWorkRequest;
  onRespond: (args: { requestId: string; approve: boolean }) => Promise<unknown>;
}

function rupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN")}`;
}

/**
 * The customer's approve/decline card for a mid-job additional-work request
 * (AWR-2). Shows the quoted price and what it's for before any action;
 * once the customer responds (or the request auto-declines), it stops
 * offering the buttons.
 */
export function AdditionalWorkCard({ request, onRespond }: AdditionalWorkCardProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const expired = request.status === "EXPIRED" || Date.parse(request.expiresAt) <= Date.now();
  const answered = request.status === "APPROVED" || request.status === "DECLINED";

  async function respond(approve: boolean) {
    setBusy(true);
    setError(null);
    try {
      await onRespond({ requestId: request.id, approve });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your response. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Additional work requested" className="scc-awr-card">
      <h2>Your detailer found extra work</h2>
      <p>{request.customDescription ?? "Additional service"}</p>
      <p>
        <strong>{rupees(request.quotedPricePaise)}</strong>
        {request.photoIds.length > 0 ? ` · ${request.photoIds.length} photo(s) attached` : ""}
      </p>
      {request.requiresManagerApproval && request.managerApprovedById == null ? (
        <p role="status">Waiting for our team to confirm this quote…</p>
      ) : null}

      {error ? <p role="alert">{error}</p> : null}

      {request.status === "APPROVED" ? (
        <p role="status">Approved — your detailer is doing the extra work.</p>
      ) : request.status === "DECLINED" ? (
        <p role="status">Declined — your detailer will finish the original service.</p>
      ) : expired ? (
        <p role="status">This request expired and was automatically declined.</p>
      ) : (
        <div>
          <Button
            type="button"
            variant="secondary"
            disabled={busy || answered}
            onClick={() => void respond(false)}
          >
            Decline
          </Button>
          <Button
            type="button"
            disabled={busy || answered || (request.requiresManagerApproval && request.managerApprovedById == null)}
            onClick={() => void respond(true)}
          >
            {busy ? "Sending…" : `Approve ${rupees(request.quotedPricePaise)}`}
          </Button>
        </div>
      )}
    </section>
  );
}
